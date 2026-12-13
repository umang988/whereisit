# WhereIsIt - UX foundations

Status: Draft v0.1   Last updated: 2026-12-13
These are structure and behaviour only. The visual identity (palette, typefaces, brand) is set in Phase 0 using the frontend-design skill, then recorded in section 7.

## 1. Design principles

1. **Ask in 30 seconds.** Someone with an urgent need is typing one-handed. One screen, smart defaults, nothing required that we can infer.
2. **Show why to trust.** Every recommendation shows who made it, how close they live, how they know, and whether it worked for others. Evidence beats stars.
3. **Paid is always labelled.** Business content is labelled in text and looks visibly different from community content. It is never mixed into community ranking.
4. **Local by default.** Everything starts from the person's locality. Distance is always visible.
5. **Built for a mid-range phone with a weak signal.** Skeleton screens, optimistic updates, small images, and drafts that survive a lost connection.

## 2. Navigation

**App (Android, iOS and web): 5 bottom tabs**

| Tab | Purpose |
|---|---|
| Home | "Can you help?": open requests nearby in categories I know, plus recently solved ones |
| Explore | Search, and browse categories and places near me |
| Ask (centre, prominent) | Post a request |
| Activity | My requests, my suggestions, notifications |
| Profile | My local reputation, preferences, settings, help, delete account |

Sign-in is deferred. People browse freely and are asked to sign in (Google, Apple on iOS, or an email code) at their first post, suggestion or vote, and the action they were taking continues afterwards. The one-time phone check comes later still: at the first suggestion, vote or confirmation, never at sign-in, so asking stays fast.

**Console (web), role-based**
- Business: Dashboard, Leads, My listing, Promotions, Credits and billing, Insights, Settings.
- Admin: Moderation queue, Business verification, Content, Cities and categories, Users, Metrics, Audit log.

## 3. Key screens (wireframes)

### Sign in (shown at the first post, suggestion or vote)
```
+----------------------------------------+
| x                                      |
| Sign in to post your request           |  names the action they started
|                                        |
| [ G  Continue with Google            ] |
| [    Continue with Apple             ] |  iOS and web
|                                        |
| Or get a code by email                 |
| [ you@example.com                    ] |
| [ Send code ]                          |
|                                        |
| By continuing you agree to the terms   |
| and community guidelines.              |
+----------------------------------------+

Enter the code we sent to you@example.com
[ _ _ _ _ _ _ ]        autocomplete="one-time-code", paste allowed
Resend in 0:45    Use a different email
```

### Verify your phone (once, at the first suggestion, vote or confirmation)
```
+----------------------------------------+
| Verify your phone once                 |
| Suggestions, votes and confirmations   |
| only count from verified people. This  |
| stops businesses faking support.       |
| Your number is never shown to anyone.  |
|                                        |
| +91 [ 98xxx xxxxx                    ] |
| [ Send code on WhatsApp ]              |
+----------------------------------------+

Enter the code from WhatsApp
[ _ _ _ _ _ _ ]
Didn't get it? Resend in 0:45
```
After verifying, the suggestion, vote or confirmation they started is completed automatically.

### Ask
```
+----------------------------------------+
| <  Ask people nearby                   |
|                                        |
| What do you need?                      |
| [ Tailor who can alter a blazer by    ]|
| [ Friday                              ]|
|                                        |
| Category  [ Tailoring        v ]       |  suggested from the text, editable
| Where     [ Baner, Pune      v ]       |  defaults to my locality
| When      (Today) (This week) (Any time)|
| + Photo   + Budget                     |
|                                        |
| Already answered nearby                |
|   Blazer alteration near Baner?        |
|   3 suggestions, 2 confirmed           |
|                                        |
| Let businesses respond      [ on  ]    |  R2
|                                        |
|           [    Post request    ]       |  thumb zone
+----------------------------------------+
```

### Request detail
```
+----------------------------------------+
| <  Request                        ...  |  ... = share, report
| Tailor who can alter a blazer by Fri   |
| Baner, 2 h ago, needed this week       |
| Neha, new to Pune (2 months)           |
|                                        |
| Suggestions from locals (3)            |
| +------------------------------------+ |
| | Lakshmi Tailors, Baner Road  1.2 km| |
| | "Did my suit in 2 days at a fair   | |
| |  price. Ask for Ravi."             | |
| | Arjun lives about 1 km away,       | |  TrustLine
| | 9 years in Pune, goes regularly    | |
| | Confirmed by 7 people              | |
| | [Helpful 12]  [Call]  [Directions] | |
| +------------------------------------+ |
|                                        |
| From businesses - Sponsored (2)        |  separate section, distinct style
| +------------------------------------+ |
| | StitchUp  [Verified business]      | |
| | "Alteration for Rs 450, ready by   | |
| |  Thursday"                         | |
| +------------------------------------+ |
|                                        |
|        [   Suggest a place   ]         |  the asker sees [Mark as found]
+----------------------------------------+
```

### Suggest a place
```
Suggest a place
[ Search places nearby...            ]
   Lakshmi Tailors, Baner Rd   7 confirmed
   + Add a place that isn't listed
Why do you recommend it?
[                                    ]
How do you know?           (required)
( I go there regularly ) ( Been once ) ( A friend told me )
Are you connected to this place?
( No ) ( I own or work there ) ( Family or a friend runs it )
[ Post suggestion ]
```

### Add a place
```
Add a place
Name      [                        ]
Category  [ Tailoring          v   ]
Location  [ map, drag the pin      ]  [Use my location]  [Type the address instead]
Phone     [ optional               ]  "Only add numbers the business shares publicly"
Photo     [ + ]
Hours     [ optional               ]
          Similar place nearby: "Laxmi Tailors, 60 m". Is it the same place?  [Yes, use it] [No]
[ Add place ]
```

### Outcome prompt (opened from a push notification, as a bottom sheet)
```
Did you find a tailor?
( Yes, it worked ) ( Partly ) ( No ) ( Found it elsewhere ) ( Still looking )
Which suggestion helped?  [ Lakshmi Tailors  v ]
Anything others should know? (optional)
[ Save ]
```

### Place page
```
Lakshmi Tailors                           [Report]
Tailoring, Baner Road, Pune
Confirmed by 7 people in the last 6 months
[Call]  [Directions]  [Share]
What locals say
  "Did my suit in 2 days..."  Arjun, goes regularly
Requests it solved (5)
Details: hours, phone. Added by the community, last checked 3 weeks ago  [Suggest an edit]
Is this your business?  [Claim it]
```

### Business lead inbox (console, R2)
```
Leads near you                         Credits: 84   [Buy credits]
[Tailoring v] [Within 3 km v] [Open only]
+-------------------------------------------------------------+
| Blazer alteration by Friday      Baner, 1.2 km, 2 h ago      |
| 3 community suggestions, 1 business response                 |
|                                     [ Respond - 4 credits ]  |
+-------------------------------------------------------------+
```

## 4. States every screen must design

| Screen | Empty | Error / offline | Other |
|---|---|---|---|
| Home feed | "No open requests near you yet. Ask something, or widen your area." | Show cached items with an "offline" bar and a retry | Location denied: pick a locality manually |
| Request detail | "No suggestions yet. We've notified people nearby who know tailoring." | Keep the draft suggestion locally, retry on reconnect | Request removed or closed; viewer has blocked the author |
| Ask | Not applicable | Save the draft locally, post when back online, show it as pending | Rate limited: say when they can post again |
| Place page | Not applicable | Cached copy | Closed, merged (redirect), or pending verification |
| Lead inbox | "No matching requests right now. Most requests come in the evening." | Retry | Not enough credits: go to Buy credits |
| Sign in | Not applicable | "We couldn't send the code. Check the address and try again." | Code wrong or expired: say which, offer resend. Google or Apple sign-in cancelled: stay on the screen, no error. |
| Phone check | Not applicable | Keep the pending action, retry | Number already linked to another account: say so and offer "Contact support". Code expired: resend. |

## 5. Trust UI components

| Component | Rule |
|---|---|
| TrustLine | Distance band ("about 1 km away"), years in the city, how they know, confirmed count. Never the exact location. |
| SponsoredLabel | The text "Sponsored" or "Business", plus a distinct container style. Never colour alone. |
| AffiliationLabel | "Owner or staff" or "Family or friend runs it". Shown before the suggestion text. |
| ConfirmationCount | "Confirmed by N people" plus the time window. Tapping it shows who and when. |
| VerifiedBusinessBadge | Only after verification. Tapping it explains what was verified. |

## 6. Words we use (glossary)

| Use | Not | Meaning |
|---|---|---|
| Request | Post, question, ticket | Something a person needs |
| Suggestion | Answer, review | A community recommendation in reply to a request |
| Business response | Ad, lead | A paid reply from a business |
| Place | Listing, vendor, POI | Any shop, service or person-run business with a location |
| Confirmed | Rated, reviewed | Someone said it worked for them |
| Local guide | Power user | A helper with high local reputation |

## 7. Tokens (structure now; values set in Phase 0)

- Spacing on a 4 px base: 4, 8, 12, 16, 24, 32, 48.
- Type: one family plus a possible display family, chosen to support Devanagari for Hindi in R3. Modular scale, base 16 px. Body line-height of 1.5 or more, higher for Indic scripts.
- Touch targets: at least 44 pt on iOS and 48 dp on Android.
- Radius and elevation: 2-3 levels, used to show hierarchy (community card vs business card vs sheet), not applied uniformly.
- Colour roles: `--ion-color-primary`, `--wi-surface-community`, `--wi-surface-business`, `--wi-text-muted`, and state colours, each with light and dark values and checked for contrast.

## 8. Accessibility commitments

WCAG 2.2 AA. Every screen is reviewed against `.claude/skills/ui-ux-design/references/checklists.md` before it is marked Done.
