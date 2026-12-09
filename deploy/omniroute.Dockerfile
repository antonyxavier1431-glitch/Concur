FROM cheaperinference/omniroute:latest

COPY --chmod=755 deploy/normalize-secret.sh /usr/local/bin/concur-normalize-secret
ENTRYPOINT ["/usr/local/bin/concur-normalize-secret", "API_KEY_SECRET", "/app/check-permissions.sh"]
CMD ["node", "dev/run-standalone.mjs"]
