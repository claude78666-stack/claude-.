# Runs `pumpbot serve`: paper trading + recording + status page.
# Used for the Hugging Face Space (free CPU tier); works on any Docker host.
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY pumpbot ./pumpbot
ENV PORT=7860 DATA_DIR=/tmp/data PYTHONUNBUFFERED=1
EXPOSE 7860
CMD ["python", "-m", "pumpbot", "--log", "", "serve"]
