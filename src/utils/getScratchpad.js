export const convertLiveblocksToScratchPad = (liveblocks) => {
  const colorTagMap = {
    "#ff7d69": "Most Priority",
    "#88CEF7": "Backlog",
    "#fffa65": "Note",
  }

  const notes = Object.values(liveblocks?.whiteboard?.meshList ?? {})
    .filter(item => item.entityType === "PostIt" || item.entityType === "Text")
    .sort((a, b) => a.order - b.order)
    .map(item => item.entityType === "Text"
      ? {
          tag: "Text",
          note_title: "Text",
          note_desc: item?.content,
          updated_by: item?.updatedBy,
          updated_at: item?.updatedAt
        }
      : {
          tag: colorTagMap[item?.color] ?? "Note",
          note_title: "PostIt",
          note_desc: item?.content,
          updated_by: item?.updatedBy,
          updated_at: item?.updatedAt
        }
    )

  const base = { left_data: { scratch_pad: { tags: [], categories: [] } } }
  const scratchPad = base.left_data.scratch_pad

  scratchPad.tags = notes.reduce((tags, { tag }) => {
    return tags.includes(tag) ? tags : [...tags, tag]
  }, scratchPad.tags)

  const categoryName = ""
  const { categories, found } = scratchPad.categories.reduce(
    ({ categories, found }, cat) => cat.name === categoryName
      ? { categories: [...categories, { ...cat, notes }], found: true }
      : { categories: [...categories, cat], found },
    { categories: [], found: false }
  )
  scratchPad.categories = found ? categories : [...categories, { name: categoryName, notes }]

  return scratchPad
}