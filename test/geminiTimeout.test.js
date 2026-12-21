const test = require('node:test')
const assert = require('node:assert/strict')
const Compatibility = require('../server/models/Compatibility')
const Listing = require('../server/models/Listing')
const TenantProfile = require('../server/models/TenantProfile')
const compatibilityService = require('../server/services/compatibilityService')

test('Gemini timeout is configurable and invalid values use the default', () => {
  const originalTimeout = process.env.GEMINI_REQUEST_TIMEOUT_MS
  try {
    process.env.GEMINI_REQUEST_TIMEOUT_MS = '2500'
    assert.equal(compatibilityService.getGeminiTimeoutMs(), 2500)

    process.env.GEMINI_REQUEST_TIMEOUT_MS = 'invalid'
    assert.equal(compatibilityService.getGeminiTimeoutMs(), 10000)
  } finally {
    if (originalTimeout === undefined) delete process.env.GEMINI_REQUEST_TIMEOUT_MS
    else process.env.GEMINI_REQUEST_TIMEOUT_MS = originalTimeout
  }
})

test('Gemini timeout falls back to deterministic compatibility scoring', async () => {
  const originals = {
    apiKey: process.env.GEMINI_API_KEY,
    timeout: process.env.GEMINI_REQUEST_TIMEOUT_MS,
    fetch: global.fetch,
    findListing: Listing.findById,
    findProfile: TenantProfile.findById,
    saveCompatibility: Compatibility.findOneAndUpdate,
  }

  const listing = {
    _id: 'listing-timeout',
    owner: 'owner-timeout',
    title: 'Studio',
    location: 'North Area',
    rent: 1000,
    availableFrom: new Date('2026-12-21'),
    roomType: 'studio',
    furnished: false,
    amenities: [],
    description: '',
  }
  const profile = {
    _id: 'profile-timeout',
    user: 'tenant-timeout',
    preferredLocations: ['South Area'],
    budgetRange: { min: 100, max: 200 },
    moveInDate: new Date('2026-01-01'),
    roomPreferences: ['private-room'],
    lifestylePreferences: [],
    bio: '',
  }

  try {
    process.env.GEMINI_API_KEY = 'test-key'
    process.env.GEMINI_REQUEST_TIMEOUT_MS = '10'
    Listing.findById = async () => listing
    TenantProfile.findById = async () => profile
    Compatibility.findOneAndUpdate = async (_query, update) => update.$set
    global.fetch = (_url, options) => new Promise((_resolve, reject) => {
      const keepAlive = setTimeout(() => {}, 100)
      options.signal.addEventListener('abort', () => {
        clearTimeout(keepAlive)
        reject(options.signal.reason)
      }, { once: true })
    })

    const result = await compatibilityService.evaluateAndSaveCompatibility(listing._id, profile._id)
    assert.equal(result.scoringMethod, 'Rule-Based')
    assert.equal(result.llmProvider, null)
    assert.equal(result.score, compatibilityService.calculateRuleBasedScore(listing, profile).score)
  } finally {
    if (originals.apiKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = originals.apiKey
    if (originals.timeout === undefined) delete process.env.GEMINI_REQUEST_TIMEOUT_MS
    else process.env.GEMINI_REQUEST_TIMEOUT_MS = originals.timeout
    global.fetch = originals.fetch
    Listing.findById = originals.findListing
    TenantProfile.findById = originals.findProfile
    Compatibility.findOneAndUpdate = originals.saveCompatibility
  }
})

test('evaluation lock clears after successful and failed persistence', async () => {
  const originals = {
    apiKey: process.env.GEMINI_API_KEY,
    fetch: global.fetch,
    findListing: Listing.findById,
    findProfile: TenantProfile.findById,
    saveCompatibility: Compatibility.findOneAndUpdate,
  }
  const listingLookups = []
  const listing = {
    owner: 'owner-cleanup',
    title: 'Studio',
    location: 'Central Pune',
    rent: 1000,
    availableFrom: new Date('2026-12-21'),
    roomType: 'studio',
    furnished: false,
    amenities: [],
    description: '',
  }
  const profile = {
    user: 'tenant-cleanup',
    preferredLocations: [],
    budgetRange: { min: 100, max: 2000 },
    moveInDate: new Date('2026-12-21'),
    roomPreferences: ['studio'],
    lifestylePreferences: [],
    bio: '',
  }
  const modelResponse = {
    score: 0,
    budgetScore: 0,
    locationScore: 0,
    dateScore: 0,
    roomTypeScore: 0,
    strengths: [],
    weaknesses: [],
    explanation: 'test response',
  }

  try {
    process.env.GEMINI_API_KEY = 'test-key'
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify(modelResponse) }] } }],
      }),
    })
    Listing.findById = async (id) => {
      listingLookups.push(String(id))
      return { ...listing, _id: id }
    }
    TenantProfile.findById = async () => profile
    Compatibility.findOneAndUpdate = async (_query, update) => update.$set

    await compatibilityService.evaluateAndSaveCompatibility('success-listing', 'success-profile')
    await compatibilityService.evaluateAndSaveCompatibility('success-listing', 'success-profile')
    assert.equal(listingLookups.filter((id) => id === 'success-listing').length, 2)

    let shouldFailPersistence = true
    Compatibility.findOneAndUpdate = async (_query, update) => {
      if (shouldFailPersistence) {
        shouldFailPersistence = false
        throw new Error('simulated persistence failure')
      }
      return update.$set
    }

    await assert.rejects(
      compatibilityService.evaluateAndSaveCompatibility('failure-listing', 'failure-profile'),
      /simulated persistence failure/,
    )
    await compatibilityService.evaluateAndSaveCompatibility('failure-listing', 'failure-profile')
    assert.equal(listingLookups.filter((id) => id === 'failure-listing').length, 2)
  } finally {
    if (originals.apiKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = originals.apiKey
    global.fetch = originals.fetch
    Listing.findById = originals.findListing
    TenantProfile.findById = originals.findProfile
    Compatibility.findOneAndUpdate = originals.saveCompatibility
  }
})
