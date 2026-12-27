FROM node:26-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY cmd/ cmd/
COPY internal/ internal/
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/parkadou ./cmd/parkadou && mkdir -p /out/data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/parkadou /parkadou
COPY --from=build --chown=nonroot:nonroot /out/data /data
COPY --from=web /web/dist /web
ENV PARKADOU_DATA=/data PARKADOU_WEB=/web
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["/parkadou"]
CMD ["serve"]
