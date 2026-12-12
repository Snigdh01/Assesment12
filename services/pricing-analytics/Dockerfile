FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8001

WORKDIR /app
RUN addgroup --system insurecore && adduser --system --ingroup insurecore insurecore

COPY services/pricing-analytics/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY services/pricing-analytics/ ./
RUN chown -R insurecore:insurecore /app
USER insurecore

EXPOSE 8001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8001/health').status==200 else 1)"
CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001"]
