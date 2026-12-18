# Security Specification — BhashaBridge AI Firestore Rules

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections belongs strictly to the verified Firebase Auth user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. No document stores sensitive PII (`email`, `phone`, `address`).
3. Every `TopicMastery`, `LearningSession`, and `QuizAttempt` document requires the parent `/users/{userId}` (or `/sessions/{sessionId}`) document to exist.
4. `uid`, `createdAt`, and `sessionId` are immutable once written; all timestamps must equal `request.time`.
5. Once a `LearningSession` transitions to `quizStatus == 'completed'`, it is locked against further updates. `QuizAttempt` documents are immutable once created.
6. All strings, IDs, integers, and bounded lists enforce strict min/max lengths and ranges (`gradeLevel` 6..12, `masteryScore` 0..100, `quizScore` 0..100, `steps.size() <= 8`, `weakConcepts.size() <= 10`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-user read/write**: User B attempts to read or write `/users/userA`.
2. **Unverified email spoofing**: Authenticated user with `email_verified: false` attempts to write `/users/{uid}`.
3. **UID spoofing in payload**: User A writes `/users/userA/sessions/s1` with `uid: "userB"`.
4. **Shadow/Ghost field injection**: User A creates `/users/userA` with extra field `isAdmin: true` or `role: "admin"`.
5. **ID Poisoning**: User A writes `/users/userA/sessions/` with a 500-char or `../bad` document ID.
6. **Denial-of-Wallet oversized string**: User A writes `questionSummary` > 500 chars or `analogy` > 1200 chars.
7. **Timestamp forgery**: User A creates a session with `createdAt` set to a past client timestamp instead of server `request.time`.
8. **Immutable field mutation**: User A updates `/users/userA` attempting to alter `createdAt` or `uid`.
9. **Terminal state bypass**: User A updates a `LearningSession` where `quizStatus == 'completed'` to reset `quizScore`.
10. **Quiz tampering**: User A attempts `update` or `delete` on `/users/userA/sessions/s1/quizzes/q1`.
11. **Unbounded array injection**: User A writes 25 items into `weakConcepts` or `steps`.
12. **Orphaned subcollection write / Blanket list**: User A attempts `list` on `/users` or creates a `QuizAttempt` referencing a non-existent `sessionId`.
