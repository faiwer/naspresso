FROM rust:1-alpine AS build

RUN apk add --no-cache build-base cmake dav1d-dev libde265-dev nasm pkgconf

WORKDIR /build
COPY Cargo.toml Cargo.lock build.rs ./
COPY crates/ crates/
COPY migrations/ migrations/
COPY src/ src/

# Link dynamically against Alpine's codecs and align the executable for Asahi's 16 KiB pages.
RUN RUSTFLAGS="-C target-feature=-crt-static -C link-arg=-Wl,-z,max-page-size=16384" \
    CARGO_PROFILE_RELEASE_STRIP=symbols \
    cargo build --locked --release --bin server

# Preserve loader and library paths while excluding everything else from the runtime.
RUN set -eu; \
    mkdir /image; \
    cp target/release/server /image/naspresso; \
    ldd /image/naspresso > /tmp/server-libs; \
    awk '$1 ~ /^\// { print $1 } $2 == "=>" && $3 ~ /^\// { print $3 }' \
        /tmp/server-libs | sort -u > /tmp/runtime-libs; \
    test -s /tmp/runtime-libs; \
    while IFS= read -r library; do \
        mkdir -p "/image${library%/*}"; \
        cp -L "$library" "/image$library"; \
    done < /tmp/runtime-libs

FROM scratch

COPY --from=build /image/ /
USER 65534:65534
ENTRYPOINT ["/naspresso"]
