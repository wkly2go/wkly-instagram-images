FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt && mkdir /state && chown 65532:65532 /state
COPY settlements.py sync.py ./
USER 65532:65532
ENTRYPOINT ["python","-B","sync.py","/run/secrets/drive.json","/state"]
CMD ["--watch","--publish"]
