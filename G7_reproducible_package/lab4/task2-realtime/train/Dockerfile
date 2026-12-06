# Training image for Lab 4 Task 2: Python + the libraries of preprocess.py and
# train_models.py. scikit-learn is pinned to the version the detector loads.
FROM docker.io/library/python:3.12-slim
RUN pip install --no-cache-dir --retries 10 --timeout 60 --root-user-action=ignore \
      pandas joblib scikit-learn==1.9.1
WORKDIR /work
