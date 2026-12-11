-- #204: emails are stored and looked up in lower case, so Foo@x.com and
-- foo@x.com are one account. A row whose lower-case form another account
-- already uses (or would also take) is left unchanged, to be merged by hand;
-- it can no longer sign in by email until then.
UPDATE users u
SET email = lower(trim(u.email))
WHERE u.email <> lower(trim(u.email))
  AND NOT EXISTS (
      SELECT 1 FROM users o
      WHERE o.id <> u.id AND lower(trim(o.email)) = lower(trim(u.email))
  );
