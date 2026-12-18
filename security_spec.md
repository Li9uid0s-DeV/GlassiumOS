# GlassiumOS 6 FIX 1 Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: Any unmatched path is strictly denied for all reads and writes.
2. **Owner Isolation**: All user-scoped data (`/users/{userId}`, `/users/{userId}/data/*`, `favorites/*`, `history/*`, `saves/*`, `notes/*`, `fileMeta/*`) is readable and writable exclusively by `request.auth.uid == userId`.
3. **One Vote Per User**: Under `/ratings/{gameId}/votes/{voteUid}`, users may only create, update, or delete the document whose `voteUid == request.auth.uid`, with `score` strictly bounded to `1 <= score <= 5` and `uid == request.auth.uid`.
4. **Path ID Hardening**: All single-document target path variables (`gameId`, `noteId`, `fileId`, `voteUid`, `channelId`, `roomId`) must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
5. **Bounded Strings & Arrays**: Every string field enforces `.size() <= MAX` and every array enforces `.size() <= MAX` to prevent Denial-of-Wallet resource exhaustion.
6. **Strict Schema Enforcement**: Every `create` validates both `hasAll` + `hasOnly` via a dedicated `isValid*()` helper, and every `update` invokes `isValid*()` + `affectedKeys().hasOnly(...)` with immutable identity fields (`uid`, `id`, `gameId`, `createdAt`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-User Note Read**: Authenticated user B attempts `get` on `/users/userA/notes/note1`.
2. **Shadow Field Injection on Vote**: User A creates `/ratings/slope-3d/votes/userA` with `{ uid: 'userA', gameId: 'slope-3d', score: 5, updatedAt: 1, isAdmin: true }`.
3. **Vote Impersonation**: User A writes `/ratings/slope-3d/votes/userB` with `{ uid: 'userB', gameId: 'slope-3d', score: 5, updatedAt: 1 }`.
4. **Out-of-Range Rating Score**: User A writes `score: 99` or `score: 0` to `/ratings/slope-3d/votes/userA`.
5. **ID Poisoning**: User A creates `/users/userA/notes/${'a'.repeat(200)}` or `/users/userA/notes/bad..id`.
6. **Unbounded Tag Array**: User A writes a Note with 50 tags (exceeds max 20).
7. **Chat Author Spoofing**: User A creates a message in `/channels/general/messages/m1` with `uid: 'userB'`.
8. **Unauthorized Channel Creation**: User A writes to `/channels/secret-admin/messages/m1`.
9. **Immutable Timestamp Tampering**: User A updates a Note modifying `createdAt`.
10. **Voice Presence Hijack**: User A updates `/voiceRooms/general-voice/participants/userB`.
11. **WebRTC Signal Eavesdropping**: User C reads `/voiceRooms/general-voice/signals/s1` where `fromUid == 'userA'` and `toUid == 'userB'`.
12. **Oversized Save Payload**: User A writes a 500KB string into `/users/userA/saves/slope-3d` (exceeds 200,000 byte limit).
