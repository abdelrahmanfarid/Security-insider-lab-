FROM maven:3.9-eclipse-temurin-8
 
# libpcap-dev provides the unversioned libpcap.so that libjnetpcap.so links against
RUN apt-get update \
 && apt-get install -y --no-install-recommends git libpcap-dev \
 && rm -rf /var/lib/apt/lists/*
 
RUN git clone --depth 1 https://github.com/ahlashkari/CICFlowMeter.git /opt/cfm
WORKDIR /opt/cfm
 
# Put the bundled jnetpcap jar into the local Maven repo, where Gradle looks for it
RUN cd jnetpcap/linux/jnetpcap-1.4.r1425 \
 && mvn -q install:install-file -Dfile=jnetpcap.jar -DgroupId=org.jnetpcap \
      -DartifactId=jnetpcap -Dversion=1.4.1 -Dpackaging=jar
 
# Repo pins Gradle 4.2, which needs Java 8.
# Under x86 emulation the JVM can hang on exit after BUILD SUCCESSFUL, so kill it
# after 5 minutes and only fail the step if the cfm launcher wasn't produced.
RUN chmod +x gradlew \
 && (timeout -k 10 300 ./gradlew --no-daemon installDist || true) \
 && test -x build/install/CICFlowMeter/bin/cfm
 
# The cfm script points at ../lib/native relative to the working dir, so run it from bin/
WORKDIR /opt/cfm/build/install/CICFlowMeter/bin
ENTRYPOINT ["./cfm"]