import sample from '../src/data/sample.json'

export const sampleData = () => structuredClone(sample)
export const at = (id, day, slotId, roomId, instructorId) => ({
  id, courseId: id.split('#')[0], day, slotId, roomId, instructorId,
})
export const types = (conflicts) => conflicts.map((c) => c.type)
