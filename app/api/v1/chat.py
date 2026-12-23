from base64 import b64encode
import json
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.v1.deps import get_current_user
from app.db.models import Attachment, Conversation, Message, User
from app.db.session import get_db
from app.schemas.chat import (
    AttachmentOut,
    ConversationCreate,
    ConversationOut,
    MessageOut,
    ReplyRequest,
    ReplyResponse,
)
from app.services import documents, llm

router = APIRouter(prefix="/chat", tags=["chat"])


async def _get_conv_owned(conv_id: UUID, user: User, db: AsyncSession) -> Conversation:
    conv = await db.get(Conversation, conv_id)
    if not conv or conv.user_id != user.id:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


def _message_out(message: Message) -> MessageOut:
    attachments = [
        AttachmentOut(
            id=item.id,
            filename=item.filename,
            content_type=item.content_type,
            image_base64=b64encode(item.image_data).decode("ascii") if item.image_data else None,
        )
        for item in message.attachments
    ]
    return MessageOut(
        id=message.id,
        role=message.role,
        content=message.content,
        created_at=message.created_at,
        attachments=attachments,
    )


async def _history(conv_id: UUID, db: AsyncSession) -> list[dict]:
    result = await db.execute(
        select(Message)
        .options(selectinload(Message.attachments))
        .where(Message.conversation_id == conv_id)
        .order_by(Message.created_at, Message.id)
    )
    return [
        {
            "id": message.id,
            "role": message.role,
            "content": message.content,
            "attachments": [
                {
                    "filename": item.filename,
                    "content_type": item.content_type,
                    "extracted_text": item.extracted_text,
                    "image_data": item.image_data,
                }
                for item in message.attachments
            ],
        }
        for message in result.scalars().all()
    ]


def _resolve_turn(history: list[dict], payload: ReplyRequest) -> tuple[list[dict], str, list[dict]]:
    current = None
    if payload.message_id:
        current = next((item for item in history if item["id"] == payload.message_id), None)
        if current is None or current["role"] != "user":
            raise HTTPException(status_code=404, detail="User message not found")
        history.remove(current)
        user_text = current["content"]
    elif payload.content is not None:
        user_text = payload.content
        if history and history[-1]["role"] == "user" and history[-1]["content"] == user_text:
            current = history.pop()
    else:
        if not history or history[-1]["role"] != "user":
            raise HTTPException(status_code=400, detail="No user message to reply to")
        current = history.pop()
        user_text = current["content"]

    if not user_text.strip():
        raise HTTPException(status_code=400, detail="Message text is empty")
    return history, user_text, current.get("attachments", []) if current else []


@router.post("/conversations", response_model=ConversationOut, status_code=201)
async def create_conversation(payload: ConversationCreate, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    conv = Conversation(user_id=user.id, title=payload.title)
    db.add(conv)
    await db.commit()
    await db.refresh(conv)
    return conv


@router.get("/conversations", response_model=list[ConversationOut])
async def list_conversations(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Conversation).where(Conversation.user_id == user.id))
    return result.scalars().all()


@router.delete("/conversations/{conv_id}", status_code=204)
async def delete_conversation(
    conv_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    conversation = await _get_conv_owned(conv_id, user, db)
    await db.delete(conversation)
    await db.commit()
    return Response(status_code=204)


@router.get("/conversations/{conv_id}/messages", response_model=list[MessageOut])
async def list_messages(conv_id: UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    await _get_conv_owned(conv_id, user, db)
    result = await db.execute(
        select(Message)
        .options(selectinload(Message.attachments))
        .where(Message.conversation_id == conv_id)
        .order_by(Message.created_at, Message.id)
    )
    return [_message_out(message) for message in result.scalars().all()]


@router.post("/conversations/{conv_id}/messages", response_model=MessageOut, status_code=201)
async def add_message(
    conv_id: UUID,
    content: str = Form(default=""),
    files: list[UploadFile] | None = File(default=None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _get_conv_owned(conv_id, user, db)
    files = files or []
    if len(files) > documents.MAX_FILES:
        raise HTTPException(status_code=400, detail=f"Attach up to {documents.MAX_FILES} files per message.")
    if not content.strip() and not files:
        raise HTTPException(status_code=400, detail="Write a message or attach a file.")
    if len(content) > 20_000:
        raise HTTPException(status_code=400, detail="Messages are limited to 20,000 characters.")

    prepared = []
    total_bytes = 0
    image_count = 0
    for upload in files:
        filename = (upload.filename or "attachment").replace("\\", "/").split("/")[-1][:255]
        data = await upload.read(documents.MAX_FILE_BYTES + 1)
        total_bytes += len(data)
        if total_bytes > 16 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Combined attachments are limited to 16 MB.")
        try:
            content_type, extracted_text, image_data = documents.read_attachment(filename, data)
        except documents.UnsupportedAttachment as exc:
            raise HTTPException(status_code=415, detail=str(exc)) from exc
        image_count += bool(image_data)
        if image_count > documents.MAX_IMAGES:
            raise HTTPException(status_code=400, detail=f"Attach up to {documents.MAX_IMAGES} images per message.")
        prepared.append((filename, content_type, extracted_text, image_data))

    message = Message(conversation_id=conv_id, role="user", content=content.strip())
    for filename, content_type, extracted_text, image_data in prepared:
        message.attachments.append(Attachment(
            filename=filename,
            content_type=content_type,
            extracted_text=extracted_text,
            image_data=image_data,
        ))
    db.add(message)
    await db.commit()
    await db.refresh(message)
    # A newly created message has no loaded attachments collection after the
    # commit. Load it explicitly before _message_out reads the relationship;
    # async SQLAlchemy cannot perform that lazy load during serialization.
    result = await db.execute(
        select(Message)
        .options(selectinload(Message.attachments))
        .where(Message.id == message.id)
    )
    return _message_out(result.scalar_one())


@router.post("/conversations/{conv_id}/reply", response_model=ReplyResponse)
async def reply(conv_id: UUID, payload: ReplyRequest, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    await _get_conv_owned(conv_id, user, db)
    history, user_text, attachments = _resolve_turn(await _history(conv_id, db), payload)
    try:
        reply_text = llm.generate_reply(history, user_text, attachments)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI service error: {type(exc).__name__}") from exc

    ai_message = Message(conversation_id=conv_id, role="assistant", content=reply_text)
    db.add(ai_message)
    await db.commit()
    await db.refresh(ai_message)
    return ReplyResponse(reply=reply_text, message_id=ai_message.id)


@router.post("/conversations/{conv_id}/stream")
async def stream(conv_id: UUID, payload: ReplyRequest, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    await _get_conv_owned(conv_id, user, db)
    history, user_text, attachments = _resolve_turn(await _history(conv_id, db), payload)

    async def generate():
        full = []
        try:
            async for token in llm.stream_reply(history, user_text, attachments):
                full.append(token)
                yield f"data: {json.dumps(token, ensure_ascii=False)}\n\n"
        except Exception as exc:
            yield f"data: [ERROR] {type(exc).__name__}\n\n"
        text = "".join(full)
        if text:
            ai_message = Message(conversation_id=conv_id, role="assistant", content=text)
            db.add(ai_message)
            try:
                await db.commit()
            except Exception:
                await db.rollback()
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
