# Detector image for Lab 4 Task 2: CICFlowMeter (flow meter, from Lab 2 Task 1)
# plus Python and the ML libraries (from Lab 2 Task 4) in one image.
#
# CICFlowMeter's jnetpcap native library is x86-64 only, so this image is built
# and run as linux/amd64 (emulated on Apple Silicon).
FROM docker.io/library/maven:3.9-eclipse-temurin-8

# libpcap-dev provides the unversioned libpcap.so that libjnetpcap.so links against
RUN apt-get update \
 && apt-get install -y --no-install-recommends git libpcap-dev python3-pip \
 && rm -rf /var/lib/apt/lists/*

RUN git clone --depth 1 https://github.com/ahlashkari/CICFlowMeter.git /opt/cfm
WORKDIR /opt/cfm

# Put the bundled jnetpcap jar into the local Maven repo, where Gradle looks for it
RUN cd jnetpcap/linux/jnetpcap-1.4.r1425 \
 && mvn -q install:install-file -Dfile=jnetpcap.jar -DgroupId=org.jnetpcap \
      -DartifactId=jnetpcap -Dversion=1.4.1 -Dpackaging=jar

# The repo pins Gradle 4.2 (needs Java 8). Under x86 emulation the JVM can hang
# on exit after BUILD SUCCESSFUL, so stop it after 5 minutes and only fail if
# the cfm launcher was not produced.
RUN chmod +x gradlew \
 && (timeout -k 10 300 ./gradlew --no-daemon installDist || true) \
 && test -x build/install/CICFlowMeter/bin/cfm

# scikit-learn is pinned to the version the Lab 2 model was trained with
RUN pip3 install --default-timeout=300 --retries 10 --break-system-packages --no-cache-dir pandas joblib scikit-learn==1.9.1

WORKDIR /app
COPY detect_live.py replay_flows.py attack_flows.csv ./
COPY models/ models/
ENV PYTHONUNBUFFERED=1
ENTRYPOINT ["python3", "detect_live.py"]
