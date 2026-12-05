"""
Local OCR service (RapidOCR = PaddleOCR models on ONNX Runtime, CPU).

POST /ocr  — body: the image bytes (JPEG / PNG / WebP), Content-Type image/*
             → { "text": "...", "lines": [{ "text", "score", "box" }], "ms": 123 }
GET  /health

Only reachable inside the Docker network (the web app proxies to it after
checking the user's session). Images are processed in memory and never stored.
"""
import time

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from rapidocr_onnxruntime import RapidOCR

MAX_BYTES = 8 * 1024 * 1024
MAX_SIDE = 2000

app = FastAPI(title="moneymind-ocr", docs_url=None, redoc_url=None, openapi_url=None)
engine = RapidOCR()  # models ship inside the package — no download at runtime


@app.get("/health")
def health():
    return {"ok": True, "service": "ocr"}


@app.post("/ocr")
async def ocr(request: Request):
    if not request.headers.get("content-type", "").startswith("image/"):
        raise HTTPException(415, "Send the image bytes with an image/* content type")
    data = await request.body()
    if not data:
        raise HTTPException(400, "Empty image")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Image too large")

    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(415, "Not a readable image")
    h, w = img.shape[:2]
    scale = MAX_SIDE / max(h, w)
    if scale < 1:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)

    t0 = time.perf_counter()
    result, _ = engine(img)
    ms = round((time.perf_counter() - t0) * 1000)

    lines = []
    for box, text, score in result or []:
        lines.append({"text": text, "score": round(float(score), 3), "box": [[round(float(x)), round(float(y))] for x, y in box]})
    return {"text": rows_text(lines), "lines": lines, "ms": ms}


def rows_text(lines):
    """Joins boxes that sit on the same visual row (left → right), rows top → bottom.
    Keeps "TOTAL A PAGAR ... 59,99" on one line even when the photo is slightly tilted."""
    items = []
    for l in lines:
        ys = [p[1] for p in l["box"]]
        xs = [p[0] for p in l["box"]]
        items.append({"text": l["text"], "cy": (min(ys) + max(ys)) / 2, "h": max(ys) - min(ys), "x": min(xs)})
    items.sort(key=lambda i: i["cy"])
    rows = []
    for it in items:
        row = rows[-1] if rows else None
        if row and abs(it["cy"] - row["cy"]) < 0.6 * max(it["h"], row["h"], 1):
            row["items"].append(it)
            row["cy"] = sum(i["cy"] for i in row["items"]) / len(row["items"])
            row["h"] = max(row["h"], it["h"])
        else:
            rows.append({"cy": it["cy"], "h": it["h"], "items": [it]})
    return "\n".join(" ".join(i["text"] for i in sorted(r["items"], key=lambda i: i["x"])) for r in rows)
