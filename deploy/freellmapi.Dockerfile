FROM ghcr.io/tashfeenahmed/freellmapi:latest

COPY --chmod=755 deploy/normalize-secret.sh /usr/local/bin/concur-normalize-secret
ENTRYPOINT ["/usr/local/bin/concur-normalize-secret", "ENCRYPTION_KEY", "/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server/dist/index.js"]
