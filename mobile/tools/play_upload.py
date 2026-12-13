"""Upload an AAB to a Google Play track (#318).

Reads the service account JSON from GOOGLE_PLAY_SERVICE_ACCOUNT_KEY. While the
app has never been published, Play only accepts releases as drafts, so the
release is a draft until the app is live; then it is completed.

Play refuses API uploads until the app's first AAB was uploaded by hand in the
Play Console (docs/DEPLOYMENT.md).
"""
import argparse
import json
import os
import sys

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaFileUpload

SCOPE = "https://www.googleapis.com/auth/androidpublisher"


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--package", required=True)
    p.add_argument("--aab", required=True)
    p.add_argument("--track", default="internal")
    args = p.parse_args()

    info = json.loads(os.environ["GOOGLE_PLAY_SERVICE_ACCOUNT_KEY"])
    creds = service_account.Credentials.from_service_account_info(info, scopes=[SCOPE])
    api = build("androidpublisher", "v3", credentials=creds, cache_discovery=False)
    edits = api.edits()

    def release(status: str) -> int:
        """One edit: upload the bundle, put it on the track, commit. Returns the versionCode."""
        edit = edits.insert(packageName=args.package, body={}).execute()["id"]
        bundle = edits.bundles().upload(
            packageName=args.package, editId=edit,
            media_body=MediaFileUpload(args.aab, mimetype="application/octet-stream", resumable=True),
        ).execute()
        code = bundle["versionCode"]
        edits.tracks().update(
            packageName=args.package, editId=edit, track=args.track,
            body={"track": args.track, "releases": [{"versionCodes": [str(code)], "status": status}]},
        ).execute()
        edits.commit(packageName=args.package, editId=edit).execute()
        return code

    try:
        code = release("completed")
    except HttpError as e:
        # "Only releases with status draft may be created on draft app": the app
        # was never published. Nothing was committed, so start a fresh edit.
        if "status draft" not in str(e).lower():
            raise
        code = release("draft")
        print("App not published yet: release saved as a draft; roll it out in the Play Console.")
    print(f"versionCode {code} is on the {args.track} track")
    return 0


if __name__ == "__main__":
    sys.exit(main())
