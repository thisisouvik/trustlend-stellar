# TrustLend API Integration Guide

This guide describes how third-party platforms and integrations can query TrustLend lending/borrowing pools and fetch credit reputation scores for borrowers on the Stellar network.

## Base URL

All requests should be made to the root domain hosting the TrustLend application:

```http
https://trustlend.xyz/api
```
*(For local development, use `http://localhost:3000/api`)*

---

## 1. Retrieve Lending Pools

Fetch lending pools and their current deposit rates and liquidity. Omit `status` to include all pool statuses.

### Endpoint
`GET /api/pools`

### Query Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `status` | `string` | No | Filter pools by status (`active`, `paused`, or `closed`). |
| `limit` | `integer` | No | Limit the number of pools returned (default: `10`, max: `100`). |
| `cursor` | `string` | No | Opaque keyset cursor returned as `pagination.nextCursor` by the previous page. |
| `orderBy` | `string` | No | Sort column (`created_at` or `available_liquidity`, default: `created_at`). |
| `orderDirection` | `string` | No | Sort direction (`asc` or `desc`, default: `desc`). |

### Headers
```http
Accept: application/json
```

### Response Payload (200 OK)
```json
{
  "success": true,
  "pools": [
    {
      "id": "c1f77d33-e5d4-4a57-873d-fb499c7f9999",
      "name": "USDC Yield Pool A",
      "description": "High yield micro-lending pool for verified borrowers",
      "status": "active",
      "apr_bps": 1200,
      "total_liquidity": 150000,
      "available_liquidity": 120000,
      "total_borrowed": 30000,
      "borrow_cap": null,
      "created_at": "2026-06-25T21:27:34.000Z",
      "updated_at": "2026-06-25T21:27:34.000Z"
    }
  ],
  "pagination": {
    "limit": 1,
    "hasMore": true,
    "nextCursor": "eyJ2IjoiMjAyNi0wNi0yNVQyMToyNzozNC4wMDAwMDBaIiwiaWQiOiJjMWY3N2QzMy1lNWQ0LTRhNTctODczZC1mYjQ5OWM3Zjk5OTkiLCJieSI6ImNyZWF0ZWRfYXQiLCJkaXIiOiJkZXNjIn0"
  }
}
```

### Pagination
Start without a cursor. Pass `pagination.nextCursor` as `cursor` on the next request and keep `status`, `orderBy`, and `orderDirection` unchanged. Stop when `hasMore` is false and `nextCursor` is null. The old `offset` and `estimatedTotal` response fields have been removed. Non-zero offsets, malformed cursors, and cursors from a different sort return `400 Bad Request`.

### Examples

#### cURL
```bash
curl -X GET "https://trustlend.xyz/api/pools?status=active&limit=5" \
  -H "Accept: application/json"
```

#### JavaScript (Fetch)
```javascript
fetch("https://trustlend.xyz/api/pools?status=active&limit=5", {
  method: "GET",
  headers: {
    "Accept": "application/json"
  }
})
  .then(response => response.json())
  .then(data => console.log(data))
  .catch(error => console.error("Error fetching pools:", error));
```

---

## 1a. Pool Utilization History

Daily pool capacity, borrowed volume and utilization rate over a recent window. Powers the "Pool Utilization" chart on the lender dashboard.

### Endpoint
`GET /api/pools/performance`

### Query Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `range` | `string` | No | `7d`, `30d` or `90d` (default: `30d`). |
| `poolId` | `uuid` | No | Limit to one pool. Omit for the aggregate across all pools. |

### Response Payload (200 OK)
```json
{
  "success": true,
  "range": "30d",
  "days": 30,
  "poolId": null,
  "generatedAt": "2026-10-17T12:00:00.000Z",
  "points": [
    {
      "date": "2026-10-17",
      "totalLiquidity": 1000,
      "borrowed": 350,
      "available": 650,
      "utilizationRate": 35,
      "newBorrowed": 0,
      "deposits": 0,
      "withdrawals": 100
    }
  ],
  "summary": {
    "currentUtilization": 35,
    "averageUtilization": 45,
    "peakUtilization": 50,
    "currentLiquidity": 1000,
    "currentBorrowed": 350,
    "borrowedVolume": 550,
    "netFlow": 300
  }
}
```

- One point per UTC day, oldest first. Each point is the state at the end of that day, and the last point is "now".
- `utilizationRate = (borrowed / totalLiquidity) × 100`, clamped to 0–100 and rounded to two decimals.
- Amounts are in XLM. `totalLiquidity` is rebuilt from the current pool totals and the confirmed deposit / withdrawal ledger. `borrowed` is the principal of pool-funded loans still outstanding at the end of each day.

### Error Responses
- `400`: unknown `range` or malformed `poolId`.
- `503`: database not configured.

---

## 2. Check Borrower Reputation

Check the trust score, credit tier, borrowing limits, and historical credit events for any borrower registered on the platform by their Stellar public key.

### Endpoint
`GET /api/reputation`

### Query Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `address` | `string` | **Yes** | The public Stellar wallet key of the borrower (e.g. `GB...`). |

### Headers
```http
Accept: application/json
```

### Response Payload (200 OK)
```json
{
  "success": true,
  "address": "GB2R...EXAMPLE",
  "borrower_name": "Jane Doe",
  "reputation": {
    "score": 520,
    "tier": "Gold",
    "limit_xlm": 5200,
    "updated_at": "2026-06-27T13:39:40.000Z"
  },
  "history": [
    {
      "id": "e2c88f4d-175a-49bf-a86d-0075fffa99aa",
      "event_type": "loan_repay",
      "points": 50,
      "description": "On-time repayment of Loan #11",
      "created_at": "2026-06-27T13:02:37.000Z"
    },
    {
      "id": "a9d88f4d-165a-48bf-a86d-0075fffa88bb",
      "event_type": "kyc_approve",
      "points": 250,
      "description": "KYC Identity verification approved",
      "created_at": "2026-06-26T06:05:27.000Z"
    }
  ]
}
```

### Error Responses

#### Missing Wallet Address (400 Bad Request)
```json
{
  "error": "wallet address is required"
}
```

#### Profile Not Found (404 Not Found)
```json
{
  "error": "Borrower profile not found for this address"
}
```

### Examples

#### cURL
```bash
curl -X GET "https://trustlend.xyz/api/reputation?address=GB2R23XNZKHY77777777777777777777777777777777777777777777" \
  -H "Accept: application/json"
```

#### JavaScript (Fetch)
```javascript
const walletAddress = "GB2R23XNZKHY77777777777777777777777777777777777777777777";

fetch(`https://trustlend.xyz/api/reputation?address=${walletAddress}`, {
  method: "GET",
  headers: {
    "Accept": "application/json"
  }
})
  .then(response => response.json())
  .then(data => {
    if (data.success) {
      console.log(`Borrower Trust Score: ${data.reputation.score} (${data.reputation.tier})`);
    } else {
      console.error("Failed to check reputation:", data.error);
    }
  })
  .catch(error => console.error("Network error:", error));
```
