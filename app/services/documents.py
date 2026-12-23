from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from docx import Document
from pypdf import PdfReader

MAX_FILE_BYTES = 8 * 1024 * 1024
MAX_TEXT_CHARS = 60_000
MAX_FILES = 5
MAX_IMAGES = 3

TEXT_TYPES = {
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
}
IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif"}


class UnsupportedAttachment(ValueError):
    pass


def read_attachment(filename: str, data: bytes) -> tuple[str, str | None, bytes | None]:
    """Validate and extract a supported image or text document."""
    if not data:
        raise UnsupportedAttachment("The selected file is empty.")
    if len(data) > MAX_FILE_BYTES:
        raise UnsupportedAttachment(f"{filename} is larger than the 8 MB per-file limit.")

    ext = Path(filename).suffix.lower()
    if ext in IMAGE_TYPES:
        kind = IMAGE_TYPES[ext]
        signatures = {
            ".png": data.startswith(b"\x89PNG\r\n\x1a\n"),
            ".jpg": data.startswith(b"\xff\xd8\xff"),
            ".jpeg": data.startswith(b"\xff\xd8\xff"),
            ".gif": data.startswith((b"GIF87a", b"GIF89a")),
            ".webp": data.startswith(b"RIFF") and data[8:12] == b"WEBP",
        }
        if not signatures[ext]:
            raise UnsupportedAttachment(f"{filename} does not appear to be a valid {kind} image.")
        if len(data) > 4 * 1024 * 1024:
            raise UnsupportedAttachment(f"{filename} is larger than the 4 MB image limit.")
        return kind, None, data

    if ext in TEXT_TYPES:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise UnsupportedAttachment(f"{filename} must be UTF-8 encoded.") from exc
        return TEXT_TYPES[ext], text[:MAX_TEXT_CHARS], None

    if ext == ".pdf":
        if not data.startswith(b"%PDF-"):
            raise UnsupportedAttachment(f"{filename} is not a valid PDF file.")
        try:
            reader = PdfReader(BytesIO(data), strict=False)
            if reader.is_encrypted:
                raise UnsupportedAttachment(f"{filename} is password protected. Remove the password and try again.")
            text = "\n\n".join((page.extract_text() or "") for page in reader.pages[:80])
        except UnsupportedAttachment:
            raise
        except Exception as exc:
            raise UnsupportedAttachment(f"Could not read {filename} as a PDF.") from exc
        return "application/pdf", text[:MAX_TEXT_CHARS], None

    if ext == ".docx":
        try:
            with ZipFile(BytesIO(data)) as archive:
                if len(archive.infolist()) > 1000 or sum(item.file_size for item in archive.infolist()) > 30 * 1024 * 1024:
                    raise UnsupportedAttachment(f"{filename} expands beyond the safe document size limit.")
            doc = Document(BytesIO(data))
            chunks = [p.text for p in doc.paragraphs if p.text]
            for table in doc.tables:
                chunks.extend(" | ".join(cell.text for cell in row.cells) for row in table.rows)
        except UnsupportedAttachment:
            raise
        except Exception as exc:
            raise UnsupportedAttachment(f"Could not read {filename} as a Word document.") from exc
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "\n".join(chunks)[:MAX_TEXT_CHARS], None

    raise UnsupportedAttachment("Supported files: PNG, JPG, WEBP, GIF, PDF, DOCX, TXT, MD, and CSV.")
