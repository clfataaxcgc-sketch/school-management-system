# Database migrations

All migrations are repeatable, never delete records, and print what they do. **Back up first** and try them on a copy.
```bash
mongodump --uri "$MONGO_URI" --archive=backup-$(date +%F).archive          # backup
mongorestore --uri "$TEST_URI" --archive=backup-....archive --drop          # restore into a DISPOSABLE database to rehearse
```
| Script | Purpose |
|---|---|
| `npm run seed:plans -- --sync-features` | insert missing plans; add newer feature keys / storage quota to plans already stored (additive) |
| `npm run migrate:subscriptions` | give schools created before subscriptions existed a trial (otherwise they are blocked) |
| `npm run migrate:academic-years` | **dry run by default.** With `--apply`: stamp existing attendance, assignments, classes and gradebook rows with an academic year and replace the old gradebook unique index. Needs at least one academic year per school |

Gradebook note: the unique key is now (school, student, subject, class, **academic year**). On server start the old index is dropped automatically (`AUTO_FIX_INDEXES=false` to disable; dropping an index deletes no data). Old rows with no year are claimed by the active year the first time they are edited, so nothing breaks before the migration is run.
Rollback: restore the backup (the migrations only fill empty fields or add indexes).
None of these were executed against a database here.
