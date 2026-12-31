package com.hexxt.tailremote

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DownloadsTest {
  @Test
  fun readsTheExtendedNameFirst() {
    val header = "attachment; filename=\"____ 1.pdf\"; filename*=UTF-8''%D9%85%D9%84%D9%81%201.pdf"
    assertEquals("\u0645\u0644\u0641 1.pdf", dispositionName(header))
    assertEquals("it's 100%.txt", dispositionName("attachment; filename*=UTF-8''it's%20100%25.txt"))
    assertEquals("100%", dispositionName("attachment; filename*=UTF-8''100%25"))
    assertEquals("50%", dispositionName("attachment; filename*=UTF-8''50%"))
    assertEquals("caf\u00e9.txt", dispositionName("attachment; FileName*=iso-8859-1'en'caf%E9.txt"))
  }

  @Test
  fun fallsBackToThePlainName() {
    assertEquals("a; b.txt", dispositionName("attachment; filename=\"a; b.txt\""))
    assertEquals("say \"hi\".txt", dispositionName("attachment; filename=\"say \\\"hi\\\".txt\""))
    assertEquals("plain.zip", dispositionName("attachment; filename=plain.zip"))
    assertEquals("ok.txt", dispositionName("attachment; filename=\"ok.txt\"; filename*=nonsense''x.txt"))
    assertEquals("x; filename*=UTF-8''evil.txt", dispositionName("attachment; filename=\"x; filename*=UTF-8''evil.txt\""))
    assertNull(dispositionName("attachment"))
    assertNull(dispositionName(null))
  }

  @Test
  fun keepsNamesInsideTheDownloadsFolder() {
    assertEquals("_.._etc_passwd", safeFileName("../../etc/passwd"))
    assertEquals("bashrc", safeFileName(".bashrc"))
    assertEquals("download", safeFileName(" .. "))
    assertEquals("invoice_gpj.exe", safeFileName("invoice_\u202Egpj.exe"))
    assertEquals("a_b.txt", safeFileName("a\nb.txt"))
    val long = safeFileName("\u0645".repeat(300) + ".pdf")
    assertTrue(long.endsWith(".pdf") && long.toByteArray().size <= 200)
  }
}
