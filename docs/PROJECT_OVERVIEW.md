# AegisChat
## Project overview and demo guide

**Project owner:** Arjun Adhikari  
**Email:** [arjunadhikari4325@gmail.com](mailto:arjunadhikari4325@gmail.com)  
**LinkedIn:** [linkedin.com/in/arjun-adhikari-8b5340372](https://www.linkedin.com/in/arjun-adhikari-8b5340372/)

## 1. Project summary

AegisChat is a browser-based AI chat application built with FastAPI and a static HTML, CSS, and JavaScript client. It supports account sign-in, saved per-user chat history, streaming replies from a Groq-hosted language model, image and document attachments, conversation search and deletion, and optional browser voice controls.

The backend exposes a JSON API under `/api/v1`, serves the frontend from the same origin, and stores data in PostgreSQL using SQLAlchemy's async ORM.

## 2. Main features

### Advantages

- **Keeps conversations together:** each signed-in account can return to its own saved chats.
- **Shows answers as they arrive:** streamed replies make response progress visible.
- **Accepts more than plain text:** supported images and documents can provide context for a question.
- **Makes history manageable:** search chat titles and remove a conversation after confirmation.
- **Offers optional voice controls:** use speech input or turn on spoken replies when the browser supports them.
- **Keeps the local setup compact:** the FastAPI app serves both the API and frontend from one origin.

### Accounts and chat history

- Register with an email and password, then sign in to receive a bearer token.
- Each account can list, create, open, and delete its own conversations.
- Conversation titles can be filtered from the sidebar search field.
- Deleting a conversation asks for confirmation and removes the conversation's related messages and attachments.

### AI responses

- The browser saves each user message before requesting a reply.
- Assistant text is streamed to the UI as server-sent events.
- The LLM service builds a model request from conversation history and current attachments.
- Text and vision model names are configured with `LLM_MODEL` and `VISION_MODEL`.

### Attachments

- Supported images: PNG, JPG/JPEG, WEBP, GIF.
- Supported documents: PDF, DOCX, TXT, Markdown, CSV.
- Images and documents are checked and extracted by `app/services/documents.py` before their data and metadata are saved.
- Per-message limit: five files total, three images maximum, 16 MB combined; images are limited to 4 MB each and other files to 8 MB each.
- PDF extraction reads up to 80 pages. Extracted text is capped before it reaches the model.
- Scanned PDFs do not receive OCR. PPTX and XLSX are not supported.

### Browser voice tools

- Voice input uses the browser's Speech Recognition API when supported.
- Optional spoken replies use the browser's speech synthesis API.
- The voice reply button stores its on/off preference in browser local storage. Turning it off cancels speech already in progress.

## 3. Architecture

```mermaid
flowchart LR
    U[User] --> UI[Browser client\nHTML, CSS, JavaScript]
    UI -->|HTTPS or local HTTP\nJSON, multipart, SSE| API[FastAPI application]
    API --> AUTH[Auth routes]
    API --> CHAT[Chat routes]
    AUTH --> SEC[JWT and password helpers]
    AUTH --> DB[(PostgreSQL)]
    CHAT --> DOC[Attachment validation and extraction]
    CHAT --> LLM[Groq LLM service]
    CHAT --> DB
    LLM --> GROQ[Groq API]
    DB --- T1[Users]
    DB --- T2[Conversations]
    DB --- T3[Messages]
    DB --- T4[Attachments]
```

### Request flow for a chat reply

1. The browser creates or selects a conversation.
2. It sends the message and optional files to the message endpoint.
3. The backend checks that the signed-in user owns the conversation and validates uploaded files.
4. The browser sends the saved message ID to the stream endpoint.
5. The backend loads message history and attachment content, then asks the Groq model for a response.
6. Text chunks are sent to the browser as server-sent events and displayed as they arrive.
7. The completed assistant message is saved to PostgreSQL.

### Data model

| Entity | Stored information | Relationship |
| --- | --- | --- |
| User | UUID, email, password hash, role, creation time | One user owns many conversations |
| Conversation | UUID, owner ID, title, creation time | One conversation contains many messages |
| Message | UUID, conversation ID, role, text, creation time | A message may have attachments |
| Attachment | UUID, message ID, filename, content type, extracted text and/or image bytes | Deleted with its parent message |

## 4. Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | HTML, CSS, vanilla JavaScript, Tailwind CSS CDN, browser Speech Recognition and Speech Synthesis APIs |
| API | Python 3.11+, FastAPI, Uvicorn, Pydantic, Pydantic Settings |
| Database | PostgreSQL, SQLAlchemy 2 async ORM, asyncpg, Alembic |
| AI | Groq Python SDK and configurable Groq chat/vision model IDs |
| Authentication | JWT via python-jose; bcrypt password hashes via Passlib |
| File processing | pypdf and python-docx, plus built-in Python text and ZIP handling |
| Checks | pytest and FastAPI TestClient |

The frontend is served directly by FastAPI; there is no separate JavaScript build step. Tailwind CSS and Inter font resources load from CDNs.

## 5. Repository map

```text
app/
  api/v1/       Authentication, dependencies, conversation and message routes
  core/         Configuration, security, rate limiting, logging
  db/           SQLAlchemy models, base metadata, async session
  schemas/      Pydantic request and response schemas
  services/     Groq LLM and attachment processing services
frontend/       index.html, app.js, style.css, brand images
docs/           Project overview and screenshot assets
alembic/        Database migration setup and migration versions
tests/          Backend tests
requirements.txt
.env.example
```

`app/services/rag.py`, `app/services/worker.py`, and `app/services/guardrails.py` are placeholders. Retrieval-augmented generation, background job processing, PII redaction, and prompt-injection checks are not active features in this version.

## 6. Run locally

### Prerequisites

- Python 3.11 or newer
- PostgreSQL and a created database
- A Groq API key

### Windows PowerShell

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `.env` and set a private `SECRET_KEY`, a working PostgreSQL `DATABASE_URL`, and `GROQ_API_KEY`. Do not commit the `.env` file. Start the local app on port 8001:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Open <http://127.0.0.1:8001>. If port 8000 returns Windows `WinError 10013`, use port 8001 or another port permitted by the computer. The application creates missing tables on startup; Alembic configuration and migration files are also present.

### Useful routes

- `GET /health` — health status
- `GET /docs` — interactive OpenAPI documentation
- `POST /api/v1/auth/register` — register
- `POST /api/v1/auth/login` — sign in
- `GET /api/v1/auth/me` — current account
- `/api/v1/chat/conversations` — list/create/delete conversations
- `/api/v1/chat/conversations/{id}/messages` — list or add messages
- `POST /api/v1/chat/conversations/{id}/stream` — stream an AI reply

Run the backend test suite with `python -m pytest`.

## 7. Configuration reference

| Setting | Description |
| --- | --- |
| `APP_NAME` | App and API display name |
| `ENV` | Environment label |
| `SECRET_KEY` | JWT signing secret |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access-token validity duration |
| `ALGORITHM` | JWT algorithm |
| `DATABASE_URL` | Async SQLAlchemy PostgreSQL URL |
| `GROQ_API_KEY` | Groq API credential |
| `LLM_MODEL` | Text chat model ID |
| `VISION_MODEL` | Image-capable model ID |
| `REDIS_URL` | Reserved; Redis is not used by the current app |

## 8. Testing details

### Automated coverage in the repository

The current pytest suite has one test: `tests/test_health.py::test_health`. It uses FastAPI `TestClient` to request `GET /health` and asserts an HTTP 200 response with JSON status `ok`.

```powershell
python -m pytest -v
```

Run just the health test with:

```powershell
python -m pytest tests/test_health.py -v
```

App settings must load from `.env`, including `SECRET_KEY`, `DATABASE_URL`, and `GROQ_API_KEY`. The health request does not call Groq, but the app lifespan connects to PostgreSQL and creates missing tables, so a reachable database is needed for the current TestClient setup.

### Manual functional checks

| Test area | Steps | Expected result |
| --- | --- | --- |
| Service startup | Start Uvicorn; open `/health`, `/`, `/docs` | API health is 200, frontend loads, docs are available |
| Account flow | Register, sign in, try invalid credentials, read `/auth/me` | Register is 201, login returns a token, invalid credentials are 401 |
| Conversation flow | Create, list, search, open and delete a chat | Creation is 201; history is account-scoped; successful delete is 204 after confirmation |
| Ownership | Use a second account to request another user's conversation | API returns 404 for the unowned resource |
| Streaming | Ask a text question and wait for `[DONE]` | Text streams into the UI and the completed assistant message is saved |
| Provider errors | In a controlled setup, test an invalid key/model or quota error | UI shows an AI reply error from the stream |
| Attachments | Upload each supported image/document type and ask about it | Images select the vision model; extracted document text enters model context |
| Upload limits | Check empty/corrupt/unsupported files, file count and size limits | Invalid/unsupported files return 415, count limits return 400, combined size over 16 MB returns 413 |
| Voice | Check input permission, spoken replies, and turning replies off mid-speech | Voice works where supported and stops when toggled off |
| Browser layout | Check desktop and mobile widths | Search, composer, history, and voice controls remain usable |

Current upload bounds are five files per message, 16 MB combined, three images, 4 MB per image, 8 MB per other file, and 80 PDF pages. These functional checks are not part of the current automated suite.

## 9. Screenshots

The downloadable slide deck is [AegisChat_Project_Overview.pptx](AegisChat_Project_Overview.pptx).

These screenshots show the app UI captured on December 23, 2026. The account email visible in the original chat screenshots has been hidden in these copies.

### Login screen

![AegisChat login screen](assets/login.png)

### New chat screen

![AegisChat new chat screen](assets/chat-home.png)

### Example question and AI answer

![AegisChat conversation with an AI answer](assets/chat-answer.png)

### Conversation deletion control

![Delete control beside a conversation](assets/delete-conversation.png)

### Voice replies enabled

![AegisChat voice replies enabled](assets/voice-replies.png)

## 10. Owner and contact

**Arjun Adhikari**  
Email: [arjunadhikari4325@gmail.com](mailto:arjunadhikari4325@gmail.com)  
LinkedIn: [https://www.linkedin.com/in/arjun-adhikari-8b5340372/](https://www.linkedin.com/in/arjun-adhikari-8b5340372/)
