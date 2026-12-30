# Import and overwrite

## TXT

1. Identify first BOM and strict UTF-8.
2. When the encoding cannot be determined, the author is asked to make it clear utf-16le,utf-16be,gb18030 Still big5.
3. Encoding preflight does not return original text examples. Do not continue parsing with replacement characters.
4. The identity of the internal reading unit is different from the displayed chapter number.
5. In the following situations, please refer to the question list and fill in the missing chapters without guessing:
   - Duplicate directory;
   - The chapter number in the volume is reset;
   - Missing seal;
   - There are no reliable chapters.

## EPUB

1. press spine The actual reading order is processed. Table of contents anchors form reading units.
2. Reserve non linear Content and footnote positioning.
3. Report errors truthfully in the following situations: text encryption, damage ZIP, Directory out of bounds,DTD, overlimited, unparsable text.
4. Font confusion does not equal the entire book DRM.
5. Only the range that can read text participates in the analysis. Image text or missing resources are not considered read.

## Preflight, import and coverage

1. The main chat preflight only returns indexes and questions.
2. Import creates a versioned local copy. User original files are read-only.
3. When the byte and parsing settings are the same, the existing version is reused.
4. Version changes, cache corruption, cancellation and interruption:
   - Verified results cannot be cleared;
   - Cannot cross the gap and mark it as complete.
5. Coverage fields:

   | Field | meaning |
   |---|---|
   | status of covered | Calculated based on non-overlapping character intervals |
   | allReadableTextCovered | It only means that all readable text has been covered |
   | fullBookEligible | It is also required that there is no blocking gap |

6. actual report by build Deliver after generation. Don't treat existing old reports as current completion status.
