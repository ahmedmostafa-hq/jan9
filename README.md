# jan9

Static page. Everything personal lives in `data/` as AES-GCM ciphertext; the
key is derived from a password in the browser with PBKDF2-SHA256 (310k) and
never leaves the device. Plain files contain only the lock screen and the
decryption code.

Rebuild after changing photos/text/audio:

    python3 tools/prep.py <raw-photos-dir> <src-dir>/photos
    node tools/build.mjs <src-dir> .
