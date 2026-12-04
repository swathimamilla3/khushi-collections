# Deploying the store

One Node process serves the website (`/`), the admin panel (`/admin`) and the API (`/api/v1`). It keeps
everything in MongoDB and Cloudinary, so it can be stopped, moved and started again at any time.

## What is needed

- Node 22.12 or later, 1 GB of memory (a sign-in of an administrator and the decoding of a large picture each
  take about 130 MB for a moment; at most two of each run at once)
- A MongoDB replica set. MongoDB Atlas is one. A single `mongod` without a replica set is refused
- A domain with HTTPS
- The services named in `LAUNCH.md`

## 1. Configuration

Copy `.env.example` to `.env` in the top folder and fill in the values. Only this file is changed. The meaning
of each value is written above it. Alternatively set them as real environment variables, which win over the file.

    chmod 600 .env

`.env` is never committed, and never copied into the Docker image.

## 2. Without Docker

    git clone <your repository> /srv/store && cd /srv/store
    npm ci
    npm run build
    npm run create-indexes
    npm run create-admin        # once; then remove ADMIN_PASSWORD from .env
    npm run preflight           # says what is missing; prints no secret
    npm start

### Keep it running: systemd

`/etc/systemd/system/store.service`:

    [Unit]
    Description=Store
    After=network-online.target
    Wants=network-online.target

    [Service]
    User=store
    WorkingDirectory=/srv/store
    Environment=NODE_ENV=production
    ExecStart=/usr/bin/node backend/scripts/start.mjs
    Restart=always
    RestartSec=5
    # The store answers what it has begun, then stops, within 10 seconds.
    KillSignal=SIGTERM
    TimeoutStopSec=20
    MemoryMax=1500M
    NoNewPrivileges=true
    ProtectSystem=strict
    ProtectHome=true
    PrivateTmp=true

    [Install]
    WantedBy=multi-user.target

    systemctl enable --now store
    journalctl -u store -f

Set `HOST=127.0.0.1` in `.env`, so that only the proxy reaches the process.

### Reverse proxy and TLS: nginx

    server {
        listen 443 ssl;
        http2 on;
        server_name shop.your-domain.in;
        ssl_certificate     /etc/letsencrypt/live/shop.your-domain.in/fullchain.pem;
        ssl_certificate_key /etc/letsencrypt/live/shop.your-domain.in/privkey.pem;
        ssl_protocols TLSv1.2 TLSv1.3;
        client_max_body_size 6m;

        location / {
            proxy_pass http://127.0.0.1:4000;
            proxy_http_version 1.1;
            proxy_set_header Host $host;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
        }
    }
    server {
        listen 80;
        server_name shop.your-domain.in;
        return 301 https://$host$request_uri;
    }

The certificate: `certbot --nginx -d shop.your-domain.in`. It renews itself.

The host name must reach the store unchanged (`Host $host`): requests from other addresses are refused. Set
`TRUST_PROXY=1` for one proxy, 2 for a CDN in front of it. Set the headers in the store, not in the proxy: the store
sends its own content security policy, HSTS and compression.

### On Windows

`npm start` runs there too. Use a service manager such as NSSM for step "Keep it running", and any reverse proxy.

## 3. With Docker

    docker build -t store .
    docker run -d --name store --restart unless-stopped --env-file .env -e HOST=0.0.0.0 -p 127.0.0.1:4000:4000 store
    docker exec store node backend/scripts/command.mjs create-indexes
    docker exec store node backend/scripts/command.mjs create-admin
    docker exec store node backend/scripts/command.mjs preflight

Docker reads `.env` literally: write values without quotes. The proxy and TLS are the same as above.

## 4. A new version

Never run `npm ci` or `npm run build` in the folder that is being served: both empty folders the running store
reads from (`node_modules`, `dist`). Build in a folder beside it. The store is down only while it restarts:

    cd /srv/store && npm run backup -- /var/backups/store
    git clone <your repository> /srv/store-new && cd /srv/store-new
    git checkout <version>
    cp -p /srv/store/.env .env          # add the values that are new in .env.example
    npm ci && npm run build
    npm run create-indexes && npm run preflight

    systemctl stop store
    mv /srv/store /srv/store-before && mv /srv/store-new /srv/store
    systemctl start store

Then look at `/api/v1/health/ready` and buy something small. The folder must belong to the user `store`, as before.
Delete `/srv/store-before` when the next version is prepared.

Or, when a few minutes of downtime do not matter, in one folder: backup, `systemctl stop store`, `git fetch`,
`git checkout <version>`, `npm ci && npm run build`, `npm run create-indexes && npm run preflight`,
`systemctl start store`.

Pages that are open in a browser go on with the old files. A page that asks for a part that is gone reloads by itself,
once; if that does not help, it says so and offers Reload. Nothing reloads while a page is merely open.

### Back to the old version

1. `systemctl stop store`, `mv /srv/store /srv/store-failed && mv /srv/store-before /srv/store`, `systemctl start store`
2. With Docker keep the old image (`docker tag store store:before`) and start it again

The data is not changed by going back. Restore a backup only when the data itself is wrong: orders that came in
after the backup would be missing, while their money was received.

## 5. Backup and restore

    npm run backup -- backups             # a new folder with the date and time
    npm run verify-backup -- backups/<folder>

A backup is the whole database as it was at one moment, also while orders come in. It is written under another name and
gets its own only when it is complete. Sign-in sessions, codes and counters are left out. Everything else is in it,
customers included: keep it where only you can read it, encrypted, and not only on the same server. Run it every
night (cron: `0 2 * * * cd /srv/store && npm run backup -- /var/backups/store`), and delete old ones yourself.
Atlas has its own backups too; these need no Atlas plan.

Pictures are in Cloudinary and not in the backup. The database keeps their addresses.

Restoring never writes into a database that holds anything:

1. Stop the store
2. In `.env`, change the database name in `MONGODB_URI` to a new one, such as `/store2`
3. `npm run restore -- backups/<folder> --database=store2`
4. `npm run preflight`, start the store, look at the last orders, compare payments with the Razorpay dashboard

Try it once before opening, into a database of another name, and drop that database afterwards.

## 6. Watching it

| What | Where | Expect |
|---|---|---|
| The process | `GET /api/v1/health/live` | 200 |
| With its database | `GET /api/v1/health/ready` | 200; 503 without the database |
| A page | `GET /` | 200 |

Any uptime service can ask these once a minute; health checks are not rate limited. Also watch: free disk, the date of the
last backup, the certificate, log lines with `"level":50` or higher, and in the admin panel Transactions (refunds that wait)
and Payment status (the last notice of Razorpay).

Logs are lines of JSON on the standard output. They hold no headers, bodies, query strings, passwords or payment data.

## 7. More than one process

Start as many as you like behind the proxy. Jobs (refunds, expired reservations, mails, missed notices of Razorpay) run in
each; every item is claimed in the database, so none is done twice. Limits for codes, sign-ins and forms are counted in
the database. Only the general limit of requests per address (`RATE_LIMIT_MAX`) is counted in each process.
