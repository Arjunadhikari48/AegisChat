from pydantic import BaseModel, Field
from uuid import UUID
from datetime import datetime


class ConversationCreate(BaseModel):
    title: str = "New Chat"


class ConversationOut(BaseModel):
    id: UUID
    title: str
    created_at: datetime

    class Config:
        from_attributes = True


class MessageCreate(BaseModel):
    content: str


class AttachmentOut(BaseModel):
    id: UUID
    filename: str
    content_type: str
    image_base64: str | None = None


class MessageOut(BaseModel):
    id: UUID
    role: str
    content: str
    created_at: datetime
    attachments: list[AttachmentOut] = Field(default_factory=list)

    class Config:
        from_attributes = True


class ReplyRequest(BaseModel):
    content: str | None = None
    message_id: UUID | None = None


class ReplyResponse(BaseModel):
    reply: str
    message_id: UUID
