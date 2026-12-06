# Python environment for both labs (Lab 2 Tasks 2-4, Lab 3 Tasks 1-3).
# Same Python (3.12) and the same pinned library versions we used for the reports,
# so nothing has to be installed on the host except Docker.
#
# Build (from the package folder):   docker build -t g7-python .
# Use:  see README.md (every Python step runs in this image)
# --default-timeout/--retries: keep the build working on slow or unstable connections
FROM python:3.12-slim

# PyTorch from its CPU-only index: avoids downloading several GB of CUDA libraries
# on x86-64 hosts. The models in Lab 3 run on the CPU.
RUN pip install --default-timeout=300 --retries 10 --no-cache-dir --root-user-action=ignore \
        --index-url https://download.pytorch.org/whl/cpu torch==2.15.0

COPY lab3/requirements.txt /tmp/requirements.txt
RUN pip install --default-timeout=300 --retries 10 --no-cache-dir --root-user-action=ignore -r /tmp/requirements.txt

# The package folder is mounted here at run time
WORKDIR /pkg
