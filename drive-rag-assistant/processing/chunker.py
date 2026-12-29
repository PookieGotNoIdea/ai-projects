def chunk(text, size=800, overlap=150):
    """Pack whole lines into chunks, repeating the last lines for context."""
    lines = []
    for line in text.split("\n"):
        while len(line) > size:
            cut = line.rfind(" ", 0, size)
            cut = cut if cut > 0 else size
            lines.append(line[:cut])
            line = line[cut:].strip()
        lines.append(line)
    chunks, cur = [], []
    for line in lines:
        if cur and len("\n".join(cur + [line])) > size:
            chunks.append("\n".join(cur).strip())
            tail = []
            for prev in reversed(cur):
                if len("\n".join([prev] + tail)) > overlap:
                    break
                tail.insert(0, prev)
            cur = tail
        cur.append(line)
    chunks.append("\n".join(cur).strip())
    return [c for c in chunks if c]
