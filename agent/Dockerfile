FROM golang:1.27-alpine AS build
WORKDIR /src
COPY agent/go.mod agent/go.sum ./
RUN go mod download
COPY agent ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -o /out/rmm-agent .

FROM alpine:3.21
RUN adduser -D -H -u 10001 agent && mkdir -p /data && chown agent:agent /data
COPY --from=build /out/rmm-agent /usr/local/bin/rmm-agent
ENV DEVICE_STATE_FILE=/data/rmm-agent.state.json
USER agent
VOLUME ["/data"]
ENTRYPOINT ["/usr/local/bin/rmm-agent"]
