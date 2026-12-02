import os
import uuid
import base64
import mimetypes
from typing import Dict, Any
from werkzeug.utils import secure_filename

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
LOCAL_UPLOADS_DIR = os.path.join(FRONTEND_DIR, "assets", "images", "uploads")
LOCAL_VIDEOS_DIR = os.path.join(FRONTEND_DIR, "assets", "videos")

# Detect storage providers from environment
CLOUDINARY_URL = os.environ.get("CLOUDINARY_URL", "").strip()
AWS_ACCESS_KEY_ID = os.environ.get("AWS_ACCESS_KEY_ID", "").strip()
AWS_SECRET_ACCESS_KEY = os.environ.get("AWS_SECRET_ACCESS_KEY", "").strip()
S3_BUCKET_NAME = os.environ.get("S3_BUCKET_NAME", "").strip()
AWS_REGION = os.environ.get("AWS_REGION", "us-east-1").strip()

HAS_CLOUDINARY = bool(CLOUDINARY_URL)
HAS_S3 = bool(AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY and S3_BUCKET_NAME)

def get_storage_provider() -> str:
    if HAS_CLOUDINARY:
        return "cloudinary"
    if HAS_S3:
        return "s3"
    return "local_or_database"

def save_media_file(file, folder: str = "products", is_video: bool = False) -> Dict[str, Any]:
    """
    Saves an uploaded media file (image or video) using the configured storage backend:
    1. Cloudinary (if CLOUDINARY_URL is configured)
    2. AWS S3 (if S3 credentials are configured)
    3. Local filesystem (if writable)
    4. Database media_storage fallback (if running on serverless read-only filesystem)
    """
    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else ("mp4" if is_video else "jpg")
    safe_name = f"{uuid.uuid4().hex[:10]}_{secure_filename(file.filename)}"
    content_type = file.content_type or mimetypes.guess_type(safe_name)[0] or "application/octet-stream"

    # 1. Cloudinary Upload
    if HAS_CLOUDINARY:
        try:
            import cloudinary
            import cloudinary.uploader
            file.seek(0)
            res = cloudinary.uploader.upload(
                file,
                folder=f"furnicraft/{folder}",
                resource_type="video" if is_video else "image",
                public_id=safe_name.rsplit(".", 1)[0]
            )
            return {
                "success": True,
                "url": res.get("secure_url") or res.get("url"),
                "filename": safe_name,
                "provider": "cloudinary",
                "media_type": "video" if is_video else "image"
            }
        except Exception as e:
            print(f"Cloudinary upload failed, falling back: {e}")

    # 2. AWS S3 Upload
    if HAS_S3:
        try:
            import boto3
            s3_client = boto3.client(
                "s3",
                aws_access_key_id=AWS_ACCESS_KEY_ID,
                aws_secret_access_key=AWS_SECRET_ACCESS_KEY,
                region_name=AWS_REGION
            )
            s3_key = f"assets/{'videos' if is_video else 'images/uploads/' + folder}/{safe_name}"
            file.seek(0)
            s3_client.upload_fileobj(
                file,
                S3_BUCKET_NAME,
                s3_key,
                ExtraArgs={"ContentType": content_type}
            )
            s3_url = f"https://{S3_BUCKET_NAME}.s3.{AWS_REGION}.amazonaws.com/{s3_key}"
            return {
                "success": True,
                "url": s3_url,
                "filename": safe_name,
                "provider": "s3",
                "media_type": "video" if is_video else "image"
            }
        except Exception as e:
            print(f"AWS S3 upload failed, falling back: {e}")

    # 3. Local Filesystem (Development / Dedicated Server)
    file.seek(0)
    file_bytes = file.read()
    
    target_dir = LOCAL_VIDEOS_DIR if is_video else os.path.join(LOCAL_UPLOADS_DIR, folder)
    target_path = os.path.join(target_dir, safe_name)
    
    saved_to_disk = False
    try:
        os.makedirs(target_dir, exist_ok=True)
        with open(target_path, "wb") as f:
            f.write(file_bytes)
        saved_to_disk = True
    except (OSError, IOError) as e:
        # Expected on Vercel's read-only filesystem outside /tmp
        print(f"Filesystem write failed (expected on serverless): {e}")

    # 4. Fallback to /tmp and Database Storage
    tmp_dir = os.path.join("/tmp", "videos" if is_video else f"uploads_{folder}")
    try:
        os.makedirs(tmp_dir, exist_ok=True)
        with open(os.path.join(tmp_dir, safe_name), "wb") as f:
            f.write(file_bytes)
    except Exception:
        pass

    # Save to database media_storage so it persists across serverless instances
    try:
        import db
        b64_content = base64.b64encode(file_bytes).decode("utf-8")
        db.execute_insert(
            """INSERT INTO media_storage (filename, folder, media_type, content_base64, mime_type)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(filename) DO UPDATE SET content_base64 = excluded.content_base64""",
            (safe_name, folder, "video" if is_video else "image", b64_content, content_type)
        )
    except Exception as dbe:
        print(f"Database media_storage backup note: {dbe}")

    relative_url = f"/assets/videos/{safe_name}" if is_video else f"/assets/images/uploads/{folder}/{safe_name}"
    return {
        "success": True,
        "url": relative_url,
        "filename": safe_name,
        "provider": "local" if saved_to_disk else "database_persisted",
        "media_type": "video" if is_video else "image"
    }

def get_media_from_storage(folder: str, filename: str):
    """
    Retrieves stored media file from local directory, /tmp, or database media_storage.
    """
    # 1. Check local directory
    target_path = os.path.join(LOCAL_UPLOADS_DIR, folder, filename)
    if os.path.exists(target_path):
        return open(target_path, "rb").read(), mimetypes.guess_type(target_path)[0] or "application/octet-stream"

    # 2. Check /tmp
    tmp_path = os.path.join("/tmp", f"uploads_{folder}", filename)
    if os.path.exists(tmp_path):
        return open(tmp_path, "rb").read(), mimetypes.guess_type(tmp_path)[0] or "application/octet-stream"

    # 3. Check database media_storage
    try:
        import db
        row = db.query_one("SELECT content_base64, mime_type FROM media_storage WHERE filename = ?", (filename,))
        if row and row.get("content_base64"):
            data = base64.b64decode(row["content_base64"])
            return data, row.get("mime_type") or "application/octet-stream"
    except Exception:
        pass

    return None, None
