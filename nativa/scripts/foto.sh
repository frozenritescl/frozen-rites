# Prints a small screenshot in the log, so it can be seen without downloading anything.
foto() { # name file.png
  echo "FOTO-INICIO $1"
  if command -v sips >/dev/null; then sips -Z 1100 -s format jpeg -s formatOptions 60 "$2" --out "$2.jpg" >/dev/null
  else convert "$2" -resize x1100 -quality 60 "$2.jpg"; fi
  base64 < "$2.jpg" | tr -d '\n' | fold -w 3000; echo
  echo "FOTO-FIN $1"
}
