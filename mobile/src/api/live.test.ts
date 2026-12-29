import { expect, it, vi } from 'vitest'

const get = vi.hoisted(() => vi.fn())
vi.mock('./client', () => ({ default: { get } }))

import { getLivePositions, getLiveRaceState } from './f1data'
import { getProjectedScores } from './scoring'

// The live screen keeps its last data only if it hears of a failure (#377).
it('live requests report a failure instead of answering with nothing', async () => {
  get.mockRejectedValue(new Error('timeout'))
  await expect(getLivePositions()).rejects.toThrow('timeout')
  await expect(getLiveRaceState()).rejects.toThrow('timeout')
  await expect(getProjectedScores('BAHRAIN_2027', 'league', 1)).rejects.toThrow('timeout')
})
