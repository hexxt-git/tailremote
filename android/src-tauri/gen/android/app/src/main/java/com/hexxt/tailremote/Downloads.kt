package com.hexxt.tailremote

import android.net.Uri
import android.webkit.MimeTypeMap
import java.io.ByteArrayOutputStream
import java.nio.charset.Charset

data class DownloadFile(val name: String, val mime: String)

/** The name and type to save a download under. The Mac sends every file as `application/octet-stream`. */
fun downloadFile(url: String, disposition: String?, mime: String?): DownloadFile {
  val name = safeFileName(dispositionName(disposition) ?: Uri.parse(url).lastPathSegment.orEmpty())
  return DownloadFile(name, mimeOf(name) ?: mime?.takeIf { it.isNotBlank() } ?: OCTET_STREAM)
}

const val OCTET_STREAM = "application/octet-stream"

fun mimeOf(name: String): String? =
  MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())

private val PARAMETER = Regex(""";\s*([^\s=;]+)\s*=\s*("(?:\\.|[^"\\])*"|[^;]*)""")

/** Reads `filename*=` (RFC 5987), then `filename=`, which only holds an ASCII copy of the name. */
fun dispositionName(disposition: String?): String? {
  val parameters = PARAMETER.findAll(disposition ?: return null)
    .associate { it.groupValues[1].lowercase() to it.groupValues[2].trim() }
  return parameters["filename*"]?.let(::decodeExtended)?.ifBlank { null }
    ?: parameters["filename"]?.let(::unquote)?.ifBlank { null }
}

private fun unquote(value: String) =
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    value.substring(1, value.length - 1).replace(Regex("""\\(.)"""), "$1")
  } else value

private fun decodeExtended(value: String): String? {
  val parts = unquote(value).split('\'', limit = 3)
  if (parts.size != 3) return null
  val charset = runCatching { Charset.forName(parts[0]) }.getOrNull() ?: return null
  val text = parts[2]
  val bytes = ByteArrayOutputStream()
  var i = 0
  while (i < text.length) {
    val code = if (text[i] == '%' && i + 2 < text.length) text.substring(i + 1, i + 3).toIntOrNull(16) else null
    if (code != null) {
      bytes.write(code)
      i += 3
    } else {
      bytes.write(text[i].toString().toByteArray(charset))
      i++
    }
  }
  return String(bytes.toByteArray(), charset)
}

private const val MAX_NAME_BYTES = 200
private val UNSAFE = Regex("""[/\\:*?"<>|\p{Cntrl}]""")
private val BIDI = Regex("[\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]")

/** A single file name that shared storage accepts, with its extension kept. */
fun safeFileName(raw: String): String {
  val name = raw.replace(BIDI, "").replace(UNSAFE, "_").trim().trimStart('.').trimEnd('.', ' ')
  if (name.isEmpty()) return "download"
  val dot = name.lastIndexOf('.')
  val extension = if (dot > 0 && name.length - dot <= 12) name.substring(dot) else ""
  var stem = name.removeSuffix(extension)
  while ((stem + extension).toByteArray().size > MAX_NAME_BYTES) {
    stem = stem.dropLast(if (stem.last().isLowSurrogate()) 2 else 1)
  }
  return stem + extension
}
