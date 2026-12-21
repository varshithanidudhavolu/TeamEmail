import os, json, urllib.request
from dotenv import load_dotenv

load_dotenv()
key = os.getenv("GEMINI_API_KEY")
url = f"https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key={key}"
data = json.load(urllib.request.urlopen(url))

for m in data["models"]:
    if "generateContent" in m.get("supportedGenerationMethods", []):
        print(m["name"])