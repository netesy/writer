/**
 * Material package slicing constants(design §4.1):Gather in one place,Follow up novelConfig timeonlyChangeSource.
 * The number of words is always based on code points.(Array.from).VolumeBeared by a fixed number of items,Not availablesegmentupper limit,NoTruncate.
 */

export const MaterialBudget = {
  NumberOfWordsAtTheEndOfThePreviousChapter: 800,
  NumberOfRecentChapterSummaries: 3,
  TheMostRecentNumberOfTimelineItems: 20,
  TheMostRecentNumberOfArticlesInTheStyleOfWriting: 5,
} as const
