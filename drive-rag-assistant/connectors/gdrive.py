import os
from google.oauth2 import service_account
from googleapiclient.discovery import build

FOLDER = "application/vnd.google-apps.folder"
GDOC = "application/vnd.google-apps.document"

def _service():
    creds = service_account.Credentials.from_service_account_file(
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"],
        scopes=["https://www.googleapis.com/auth/drive.readonly"])
    return build("drive", "v3", credentials=creds, cache_discovery=False)

def list_files(folder_id, path="", svc=None):
    svc = svc or _service()
    if not path:
        svc.files().get(fileId=folder_id, supportsAllDrives=True).execute()  # fail loudly if no access
    token = None
    while True:
        res = svc.files().list(
            q=f"'{folder_id}' in parents and trashed=false",
            fields="nextPageToken, files(id,name,mimeType,modifiedTime)",
            pageSize=100, pageToken=token,
            supportsAllDrives=True, includeItemsFromAllDrives=True).execute()
        for f in res["files"]:
            if f["mimeType"] == FOLDER:
                yield from list_files(f["id"], f"{path}{f['name']}/", svc)
            else:
                yield {**f, "folder": path.rstrip("/"), "svc": svc}
        token = res.get("nextPageToken")
        if not token:
            return

def download(f):
    api = f["svc"].files()
    if f["mimeType"] == GDOC:
        return api.export_media(fileId=f["id"], mimeType="text/plain").execute()
    return api.get_media(fileId=f["id"]).execute()
