# Database

PostgreSQL 16 is the system of record.

- **Schema source of truth:** SQLAlchemy models in `backend/app/models.py`.
- **Migrations:** Alembic revisions in `backend/alembic/versions/` (initial revision `0001_initial`).
- **Local container:** `db` service in `docker-compose.yml` using the named volume `stockflow_postgres_data`, mounted at `/var/lib/postgresql/data`.
- **Kubernetes (later stage):** PostgreSQL StatefulSet with a PersistentVolumeClaim; credentials in a Secret.

```bash
cd backend
alembic upgrade head      # apply migrations
alembic current           # show current revision
alembic history           # list revisions
```

Never store database data in the container filesystem. Always use the named volume locally and a PVC in Kubernetes.
