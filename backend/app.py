
from flask import Flask, jsonify, request, session, send_from_directory
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from functools import wraps
from flask_limiter import Limiter
import sqlite3
import os
import uuid
import psutil

app = Flask(__name__)

limiter = Limiter(
    key_func=lambda: request.remote_addr,
    app=app,
    default_limits=[]
)

app.config["SESSION_COOKIE_SECURE"] = False
app.config["SECRET_KEY"] = os.environ.get("CLOUDPULSE_SECRET_KEY")

if not app.config["SECRET_KEY"]:
    raise RuntimeError(
        "CLOUDPULSE_SECRET_KEY is not set. Set it before starting CloudPulse."
    )

app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024

USER_STORAGE_LIMIT = 50 * 1024 * 1024

from flask_cors import CORS

CORS(
    app,
    resources={
        r"/api/*": {
            "origins": [
                "http://localhost:5173",
                "http://127.0.0.1:5173",
            ]
        }
    },
    supports_credentials=True,
)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "cloudpulse.db")
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")


def get_db():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_db():
    os.makedirs(UPLOAD_DIR, exist_ok=True)

    with get_db() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                original_name TEXT NOT NULL,
                stored_name TEXT NOT NULL,
                size INTEGER NOT NULL,
                uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS metrics (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                cpu_percent REAL NOT NULL,
                memory_percent REAL NOT NULL,
                disk_percent REAL NOT NULL,
                network_sent_mb REAL NOT NULL,
                network_received_mb REAL NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)

        db.execute("""
            CREATE INDEX IF NOT EXISTS idx_metrics_user_id
            ON metrics (user_id, id DESC)
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS alert_settings (
                user_id INTEGER PRIMARY KEY,
                cpu_threshold REAL NOT NULL DEFAULT 80,
                memory_threshold REAL NOT NULL DEFAULT 85,
                disk_threshold REAL NOT NULL DEFAULT 90,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                metric TEXT NOT NULL,
                value REAL NOT NULL,
                threshold REAL NOT NULL,
                severity TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                message TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                resolved_at TEXT,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)

        db.execute("""
            CREATE INDEX IF NOT EXISTS idx_alerts_user_status
            ON alerts (user_id, status, id DESC)
        """)


def get_alert_settings(db, user_id):
    """Return saved per-user thresholds, creating defaults when needed."""
    db.execute(
        "INSERT OR IGNORE INTO alert_settings (user_id) VALUES (?)",
        (user_id,)
    )
    row = db.execute(
        """SELECT cpu_threshold, memory_threshold, disk_threshold, updated_at
           FROM alert_settings WHERE user_id = ?""",
        (user_id,)
    ).fetchone()
    return dict(row)



def update_alert_state(db, user_id, metric, value, threshold, label):
    """Maintain one active alert per metric with a 5-point recovery buffer."""

    active = db.execute(
        """SELECT id FROM alerts
           WHERE user_id = ? AND metric = ? AND status = 'active'
           ORDER BY id DESC LIMIT 1""",
        (user_id, metric)
    ).fetchone()

    # If an alert is already active, don't resolve it until usage
    # falls at least 5 percentage points below its threshold.
    if active:
        if value < threshold - 5:
            db.execute(
                """UPDATE alerts
                   SET status = 'resolved',
                       resolved_at = CURRENT_TIMESTAMP
                   WHERE id = ?""",
                (active["id"],)
            )
        else:
            severity = (
                "critical"
                if value >= min(100, threshold + 10)
                else "warning"
            )
            db.execute(
                """UPDATE alerts
                   SET value = ?, threshold = ?, severity = ?, message = ?
                   WHERE id = ?""",
                (
                    value,
                    threshold,
                    severity,
                    f"{label} usage is {value:.1f}%, "
                    f"meeting or exceeding the {threshold:.1f}% threshold.",
                    active["id"]
                )
            )
        return

    # Create an alert only when no active alert exists.
    if value >= threshold:
        severity = (
            "critical"
            if value >= min(100, threshold + 10)
            else "warning"
        )
        db.execute(
            """INSERT INTO alerts
               (user_id, metric, value, threshold, severity, status, message)
               VALUES (?, ?, ?, ?, ?, 'active', ?)""",
            (
                user_id,
                metric,
                value,
                threshold,
                severity,
                f"{label} usage is {value:.1f}%, "
                f"meeting or exceeding the {threshold:.1f}% threshold."
            )
        )



def login_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"error": "Please sign in first."}), 401
        return function(*args, **kwargs)

    return wrapper


@app.route("/")
def home():
    return jsonify({
        "project": "CloudPulse",
        "status": "running",
        "message": "Welcome to CloudPulse Cloud Platform!"
    })


@app.route("/health")
def health():
    return jsonify({"status": "healthy"})


# System monitoring API. These readings are from the machine running Flask.
@app.route("/api/monitor", methods=["GET"])
@login_required
def monitor_system():
    memory = psutil.virtual_memory()

    # Use the Windows system drive, or the root drive on other systems.
    disk_path = os.path.abspath(os.sep)
    disk = psutil.disk_usage(disk_path)
    network = psutil.net_io_counters()

    metrics = {
        "cpu_percent": psutil.cpu_percent(interval=0.5),
        "memory_percent": memory.percent,
        "memory_total_gb": round(memory.total / (1024 ** 3), 2),
        "memory_used_gb": round(memory.used / (1024 ** 3), 2),
        "disk_percent": disk.percent,
        "disk_total_gb": round(disk.total / (1024 ** 3), 2),
        "disk_used_gb": round(disk.used / (1024 ** 3), 2),
        "network_sent_mb": round(network.bytes_sent / (1024 ** 2), 2),
        "network_received_mb": round(network.bytes_recv / (1024 ** 2), 2)
    }

    user_id = session["user_id"]
    with get_db() as db:
        db.execute(
            """INSERT INTO metrics
               (user_id, cpu_percent, memory_percent, disk_percent,
                network_sent_mb, network_received_mb)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (
                user_id,
                metrics["cpu_percent"],
                metrics["memory_percent"],
                metrics["disk_percent"],
                metrics["network_sent_mb"],
                metrics["network_received_mb"]
            )
        )

        # Keep the newest 2,000 samples per user to prevent unlimited growth.
        db.execute(
            """DELETE FROM metrics
               WHERE user_id = ? AND id NOT IN (
                   SELECT id FROM metrics
                   WHERE user_id = ?
                   ORDER BY id DESC LIMIT 2000
               )""",
            (user_id, user_id)
        )

        settings = get_alert_settings(db, user_id)
        update_alert_state(
            db, user_id, "cpu", metrics["cpu_percent"],
            settings["cpu_threshold"], "CPU"
        )
        update_alert_state(
            db, user_id, "memory", metrics["memory_percent"],
            settings["memory_threshold"], "Memory"
        )
        update_alert_state(
            db, user_id, "disk", metrics["disk_percent"],
            settings["disk_threshold"], "Disk"
        )

        # Basic explainable anomaly detection: compare CPU/RAM to the previous
        # 10 saved samples and alert on a large, high-usage spike.
   
        # Basic explainable anomaly detection.
        # Compare the current reading with up to 10 previous samples.
        previous = db.execute(
            """SELECT cpu_percent, memory_percent
               FROM metrics
               WHERE user_id = ?
               ORDER BY id DESC
               LIMIT 11""",
            (user_id,)
        ).fetchall()

        # The newest sample is already stored, so exclude it
        # when calculating the historical baseline.
        baseline_rows = previous[1:]

        if len(baseline_rows) >= 5:
            avg_cpu = sum(
                row["cpu_percent"] for row in baseline_rows
            ) / len(baseline_rows)

            avg_memory = sum(
                row["memory_percent"] for row in baseline_rows
            ) / len(baseline_rows)

            cpu_anomaly = (
                metrics["cpu_percent"] >= 70
                and metrics["cpu_percent"] >= avg_cpu + 30
            )

            memory_anomaly = (
                metrics["memory_percent"] >= 85
                and metrics["memory_percent"] >= avg_memory + 15
            )

            # Create or update a CPU anomaly only when the
            # current reading actually qualifies as an anomaly.
            if cpu_anomaly:
                update_alert_state(
                    db,
                    user_id,
                    "cpu_anomaly",
                    metrics["cpu_percent"],
                    min(100, avg_cpu + 30),
                    "CPU anomaly"
                )
            else:
                db.execute(
                    """UPDATE alerts
                       SET status = 'resolved',
                           resolved_at = CURRENT_TIMESTAMP
                       WHERE user_id = ?
                         AND metric = 'cpu_anomaly'
                         AND status = 'active'""",
                    (user_id,)
                )

            # Apply the same rule to RAM anomalies.
            if memory_anomaly:
                update_alert_state(
                    db,
                    user_id,
                    "memory_anomaly",
                    metrics["memory_percent"],
                    min(100, avg_memory + 15),
                    "Memory anomaly"
                )
            else:
                db.execute(
                    """UPDATE alerts
                       SET status = 'resolved',
                           resolved_at = CURRENT_TIMESTAMP
                       WHERE user_id = ?
                         AND metric = 'memory_anomaly'
                         AND status = 'active'""",
                    (user_id,)
                )
        else:
            # Wait for sufficient historical samples before
            # making anomaly decisions.
            pass

    return jsonify(metrics)


@app.route("/api/monitor/history", methods=["GET"])
@login_required
def monitor_history():
    try:
        limit = int(request.args.get("limit", "100"))
    except (TypeError, ValueError):
        limit = 100

    limit = max(1, min(limit, 200))

    with get_db() as db:
        rows = db.execute(
            """SELECT recorded_at, cpu_percent, memory_percent,
                      disk_percent, network_sent_mb, network_received_mb
               FROM metrics
               WHERE user_id = ?
               ORDER BY id DESC
               LIMIT ?""",
            (session["user_id"], limit)
        ).fetchall()

    # Return oldest-to-newest so chart libraries can draw the timeline naturally.
    samples = [dict(row) for row in reversed(rows)]
    return jsonify({"samples": samples, "count": len(samples)})


@app.route("/api/alerts/settings", methods=["GET"])
@login_required
def read_alert_settings():
    with get_db() as db:
        settings = get_alert_settings(db, session["user_id"])
    return jsonify(settings)


@app.route("/api/alerts/settings", methods=["PUT"])
@login_required
def save_alert_settings():
    data = request.get_json(silent=True) or {}
    fields = {
        "cpu_threshold": "CPU",
        "memory_threshold": "Memory",
        "disk_threshold": "Disk"
    }
    values = {}

    for field, label in fields.items():
        value = data.get(field)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return jsonify({"error": f"{label} threshold must be a number from 1 to 100."}), 400
        if not 1 <= value <= 100:
            return jsonify({"error": f"{label} threshold must be between 1 and 100."}), 400
        values[field] = float(value)

    with get_db() as db:
        db.execute(
            """INSERT INTO alert_settings
               (user_id, cpu_threshold, memory_threshold, disk_threshold, updated_at)
               VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
               ON CONFLICT(user_id) DO UPDATE SET
                 cpu_threshold = excluded.cpu_threshold,
                 memory_threshold = excluded.memory_threshold,
                 disk_threshold = excluded.disk_threshold,
                 updated_at = CURRENT_TIMESTAMP""",
            (session["user_id"], values["cpu_threshold"],
             values["memory_threshold"], values["disk_threshold"])
        )
        settings = get_alert_settings(db, session["user_id"])

    return jsonify({"message": "Alert thresholds saved.", "settings": settings})


@app.route("/api/alerts", methods=["GET"])
@login_required
def list_alerts():
    status = request.args.get("status", "all").lower()
    if status not in ("all", "active", "resolved"):
        return jsonify({"error": "Status must be all, active, or resolved."}), 400

    try:
        limit = int(request.args.get("limit", "100"))
    except (TypeError, ValueError):
        limit = 100
    limit = max(1, min(limit, 200))

    with get_db() as db:
        query = """SELECT id, metric, value, threshold, severity, status,
                          message, created_at, resolved_at
                   FROM alerts WHERE user_id = ?"""
        params = [session["user_id"]]
        if status != "all":
            query += " AND status = ?"
            params.append(status)
        query += " ORDER BY id DESC LIMIT ?"
        params.append(limit)
        rows = db.execute(query, params).fetchall()

        counts = db.execute(
            """SELECT COUNT(*) AS total,
                      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active
               FROM alerts WHERE user_id = ?""",
            (session["user_id"],)
        ).fetchone()

    return jsonify({
        "alerts": [dict(row) for row in rows],
        "total": counts["total"] or 0,
        "active": counts["active"] or 0
    })


@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}
    email = data.get("email", "")
    password = data.get("password", "")

    if not isinstance(email, str):
        return jsonify({"error": "Enter a valid email address."}), 400

    email = email.strip().lower()

    if not email or "@" not in email or len(email) > 254:
        return jsonify({"error": "Enter a valid email address."}), 400

    if not isinstance(password, str) or len(password) < 12:
        return jsonify({
            "error": "Password must be at least 12 characters."
        }), 400

    password_hash = generate_password_hash(password)

    try:
        with get_db() as db:
            db.execute(
                "INSERT INTO users (email, password_hash) VALUES (?, ?)",
                (email, password_hash)
            )
    except sqlite3.IntegrityError:
        return jsonify({
            "error": "An account with this email already exists."
        }), 409

    return jsonify({
        "message": "Account created. You can now sign in."
    }), 201


@app.route("/api/login", methods=["POST"])
@limiter.limit("5 per minute")
def login():
    data = request.get_json(silent=True) or {}
    email = data.get("email", "")
    password = data.get("password", "")

    if not isinstance(email, str) or not isinstance(password, str):
        return jsonify({"error": "Invalid email or password."}), 401

    with get_db() as db:
        user = db.execute(
            "SELECT id, email, password_hash FROM users WHERE email = ?",
            (email.strip().lower(),)
        ).fetchone()

    if not user or not check_password_hash(
        user["password_hash"], password
    ):
        return jsonify({"error": "Invalid email or password."}), 401

    session.clear()
    session["user_id"] = user["id"]
    session["email"] = user["email"]

    return jsonify({
        "message": "Login successful.",
        "user": {"email": user["email"]}
    })


@app.route("/api/me")
@login_required
def current_user():
    return jsonify({"user": {"email": session["email"]}})


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"message": "Logged out successfully."})


@app.route("/api/files", methods=["GET"])
@login_required
def list_files():
    with get_db() as db:
        rows = db.execute(
            """SELECT id, original_name, size, uploaded_at
               FROM files
               WHERE user_id = ?
               ORDER BY id DESC""",
            (session["user_id"],)
        ).fetchall()

    return jsonify({"files": [dict(row) for row in rows]})


@app.route("/api/files", methods=["POST"])
@login_required
def upload_file():
    uploaded = request.files.get("file")

    if not uploaded or not uploaded.filename:
        return jsonify({"error": "Choose a file to upload."}), 400

    original_name = secure_filename(uploaded.filename)

    if not original_name:
        return jsonify({"error": "Invalid filename."}), 400

    # Measure file content without multipart request overhead.
    uploaded.stream.seek(0, os.SEEK_END)
    incoming_size = uploaded.stream.tell()
    uploaded.stream.seek(0)

    if incoming_size == 0:
        return jsonify({"error": "Empty files are not accepted."}), 400

    if incoming_size > app.config["MAX_CONTENT_LENGTH"]:
        return jsonify({
            "error": "Maximum individual file size is 16 MB."
        }), 413

    user_id = session["user_id"]

    with get_db() as db:
        row = db.execute(
            "SELECT COALESCE(SUM(size), 0) AS total "
            "FROM files WHERE user_id = ?",
            (user_id,)
        ).fetchone()

    if row["total"] + incoming_size > USER_STORAGE_LIMIT:
        return jsonify({
            "error": "Storage limit reached. Your account has a 50 MB limit."
        }), 413

    user_dir = os.path.join(UPLOAD_DIR, str(user_id))
    os.makedirs(user_dir, exist_ok=True)

    extension = os.path.splitext(original_name)[1]
    stored_name = f"{uuid.uuid4().hex}{extension}"
    destination = os.path.join(user_dir, stored_name)

    try:
        uploaded.save(destination)
        actual_size = os.path.getsize(destination)

        # Recheck quota before recording the upload.
        with get_db() as db:
            row = db.execute(
                "SELECT COALESCE(SUM(size), 0) AS total "
                "FROM files WHERE user_id = ?",
                (user_id,)
            ).fetchone()

            if row["total"] + actual_size > USER_STORAGE_LIMIT:
                os.remove(destination)
                return jsonify({
                    "error": "Storage limit reached. Your account has a 50 MB limit."
                }), 413

            cursor = db.execute(
                """INSERT INTO files
                   (user_id, original_name, stored_name, size)
                   VALUES (?, ?, ?, ?)""",
                (user_id, original_name, stored_name, actual_size)
            )
            file_id = cursor.lastrowid

    except Exception:
        if os.path.exists(destination):
            os.remove(destination)

        app.logger.exception("File upload failed")
        return jsonify({"error": "File upload failed."}), 500

    return jsonify({
        "message": "File uploaded successfully.",
        "file": {
            "id": file_id,
            "name": original_name,
            "size": actual_size
        }
    }), 201


@app.route("/api/files/<int:file_id>/download", methods=["GET"])
@login_required
def download_file(file_id):
    with get_db() as db:
        row = db.execute(
            """SELECT original_name, stored_name
               FROM files
               WHERE id = ? AND user_id = ?""",
            (file_id, session["user_id"])
        ).fetchone()

    if not row:
        return jsonify({"error": "File not found."}), 404

    user_dir = os.path.join(UPLOAD_DIR, str(session["user_id"]))

    return send_from_directory(
        user_dir,
        row["stored_name"],
        as_attachment=True,
        download_name=row["original_name"]
    )


@app.route("/api/files/<int:file_id>", methods=["DELETE"])
@login_required
def delete_file(file_id):
    user_id = session["user_id"]

    with get_db() as db:
        row = db.execute(
            """SELECT stored_name
               FROM files
               WHERE id = ? AND user_id = ?""",
            (file_id, user_id)
        ).fetchone()

        if not row:
            return jsonify({"error": "File not found."}), 404

        db.execute(
            "DELETE FROM files WHERE id = ? AND user_id = ?",
            (file_id, user_id)
        )

    user_dir = os.path.join(UPLOAD_DIR, str(user_id))
    file_path = os.path.join(user_dir, row["stored_name"])

    if os.path.isfile(file_path):
        os.remove(file_path)

    return jsonify({"message": "File deleted successfully."})


@app.errorhandler(413)
def file_too_large(error):
    return jsonify({
        "error": "Request too large. Maximum individual file size is 16 MB."
    }), 413


@app.errorhandler(500)
def internal_server_error(error):
    app.logger.error("An internal server error occurred.")
    return jsonify({
        "error": "An unexpected server error occurred. Please try again."
    }), 500


if __name__ == "__main__":
    initialize_db()
    app.run(debug=False, port=5000)
