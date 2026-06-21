// Side-effect import: run this BEFORE importing AppModule so the audit/
// notification modules (which read APP_ROLE at definition time) skip their
// queue processors. A WS e2e that listens on a port doesn't need the workers,
// and leaving them off avoids blocking Redis connections that reject on
// shutdown. Import it as the very first line of such a spec.
process.env.APP_ROLE = 'api';
