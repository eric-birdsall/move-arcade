"""Saves an OpenAI API key in the macOS Keychain for tools/record_server.py.

    python3 tools/save_openai_key.py

Asks for the key without showing it, saves it, reads it back and asks OpenAI whether it's valid.
(`security add-generic-password -w` can't be used by hand: its prompt cuts keys off at 128 characters.)
"""
import getpass, re, subprocess, sys, urllib.error, urllib.request

SERVICE = "move-arcade-openai"


def save(key, service=SERVICE):
    # Through stdin, so the key never shows up in the list of running commands
    subprocess.run(["security", "-i"], text=True, capture_output=True,
                   input=f'add-generic-password -a "{getpass.getuser()}" -s {service} -U -w {key}\n')
    r = subprocess.run(["security", "find-generic-password", "-a", getpass.getuser(), "-s", service, "-w"],
                       capture_output=True, text=True)
    return r.returncode == 0 and r.stdout.strip() == key


def main():
    key = getpass.getpass("Paste your OpenAI API key and press Return (nothing will show): ").strip()
    if not re.fullmatch(r"sk-[A-Za-z0-9_-]{20,}", key) or key.count("sk-") > 1:
        sys.exit("That doesn't look like one OpenAI key (it should start with sk-). Nothing was saved.")
    if not save(key):
        sys.exit("The Keychain didn't save the key correctly.")
    print(f"Saved ({len(key)} characters). Checking it with OpenAI...")
    req = urllib.request.Request("https://api.openai.com/v1/models", headers={"Authorization": "Bearer " + key})
    try:
        urllib.request.urlopen(req, timeout=20).close()
        print("OpenAI accepted the key. Go back to the recording page and reload it.")
    except urllib.error.HTTPError as e:
        if e.code == 401:
            sys.exit("OpenAI rejected the key. Copy it again, or create a new one on platform.openai.com.")
        print("Saved. OpenAI knows the key but limits what it can do, so try a recording to be sure.")
    except OSError as e:
        print(f"Saved, but couldn't reach OpenAI to check it: {e}")


if __name__ == "__main__":
    main()
