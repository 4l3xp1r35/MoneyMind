FROM python:3.11-slim-bookworm

# OpenCV runtime libraries
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY services/ocr/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY services/ocr/app.py ./

# Unprivileged user
RUN useradd --system --uid 10001 ocr
USER ocr

EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
