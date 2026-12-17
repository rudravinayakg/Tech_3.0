# MongoDB Database Schema — Coercion Shield

All collections are defined via Mongoose schemas in `backend/src/models/`.

## 1. `users`
| Field | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `_id` | ObjectId | Primary Key | Auto-generated |
| `name` | String | Required | Display name |
| `email` | String | Required, Unique, Lowercase | Login identifier |
| `passwordHash` | String | Required | Bcrypt hash |
| `phone` | String | Optional | User phone |
| `protectionEnabled` | Boolean | Default `false` | Last protection preference |
| `createdAt` | Date | Auto | Timestamps |

## 2. `sessions`
| Field | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `_id` | ObjectId | Primary Key | |
| `userId` | ObjectId | Ref `User`, Required | Owner |
| `sourceType` | String | Enum: `microphone`, `text`, `audio_upload` | Capture mode |
| `status` | String | Enum: `active`, `stopped` | Session state |
| `deviceInfo` | String | Optional | Browser / platform |
| `maxRiskScore` | Number | Default `0` | Peak risk in session |
| `transcriptHistory` | Array | `[{ text, riskScore, timestamp }]` | Live session chunks |
| `startedAt` | Date | Default `Date.now` | |
| `endedAt` | Date | Optional | |

## 3. `incidents`
| Field | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `_id` | ObjectId | Primary Key | |
| `userId` | ObjectId | Ref `User`, Required | |
| `sessionId` | ObjectId | Ref `Session`, Optional | |
| `source` | String | `microphone`, `whatsapp_paste`, `sms_paste`, `audio_upload` | |
| `transcript` | String | Required | Analyzed content |
| `riskScore` | Number | `0–100` | Heuristic risk score |
| `riskLevel` | String | `Low`, `Medium`, `High` | |
| `detectedCategories` | Array | `[{ category, label, confidence, severity, explanation, matchedPhrases }]` | |
| `recommendedActions` | [String] | | Safety steps |
| `callerInfo` | String | Optional | Evidence metadata |
| `platform` | String | Optional | Call/app source |
| `notes` | String | Optional | User evidence notes |
| `preservedForReport` | Boolean | Default `false` | Marked as cybercrime evidence |
| `createdAt` | Date | Auto | |

## 4. `alerts`
| Field | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `_id` | ObjectId | Primary Key | |
| `userId` | ObjectId | Ref `User`, Required | |
| `incidentId` | ObjectId | Ref `Incident`, Required | |
| `title` | String | Required | e.g., `WARNING: POSSIBLE DIGITAL ARREST SCAM` |
| `riskScore` | Number | `0–100` | |
| `riskLevel` | String | `Medium` / `High` | |
| `detectedLabels` | [String] | | Human-readable threats |
| `recommendedActions` | [String] | | |
| `acknowledged` | Boolean | Default `false` | User dismissed/reviewed |
| `createdAt` | Date | Auto | |

## 5. `trustedcontacts`
| Field | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `_id` | ObjectId | Primary Key | |
| `userId` | ObjectId | Ref `User`, Required | |
| `name` | String | Required | Contact name |
| `relation` | String | Required | e.g., Mother, Brother |
| `phone` | String | Required | Phone number |
| `email` | String | Optional | Email address |
| `createdAt` | Date | Auto | |
