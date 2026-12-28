# Google Play closed test

[Google's rule](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)
applies to the owner's Play account (confirmed 2026-12-26, #373): production
access needs **at least 12 testers who stay opted in for 14 days in a row**, and
who really use the app. Someone who leaves and comes back starts again at day 1.
The internal test does not count. Google then reviews the application, usually
in seven days or less.

## Dates for the launch on 22 February 2027

| When | What |
| --- | --- |
| By 8 January | Collect 15 to 20 testers. Release `dev` to production, so the app shows the 2027 season |
| 11 January | Start the test. Everyone opts in and installs on the same day or the next |
| 25 January | Apply for production access, if at least 12 have been in for 14 days |
| About 1 February | Google's answer |

A start on 25 January is the latest that still fits, without time for a second round.

## Before the start (owner)

1. Publish the OAuth consent screen, or testers cannot sign in with Google (#370).
2. Play Console → finish the App content forms and the store listing with at least
   two phone screenshots.
3. Play Console → Testing → Closed testing → the default track ("Alpha"):
   countries, and a tester list with the Google account address of each tester.
   Testers are 18 or over (the app's target audience).
4. GitHub → Actions → "Android release" → Run workflow on `dev`, track `closed`.
   While the app is unpublished the release arrives as a draft: open it in the
   Play Console and roll it out. Google reviews it first, so do this a few days early.
5. Send the invitation below with the opt-in link from the Testers tab.

## During the test

- Look at the number of opted-in testers every few days; replace dropouts at once.
- Write to the testers on the days in the list below. Little use is a reason for
  Google to ask for a longer test.
- Keep a list of what testers say and what was changed because of it. The
  application asks for it, and also how testers were found, whether they used all
  features, who the app is for, what makes it special, and how many installs are
  expected in the first year.
- Ship at least one update with a fix from the feedback.

## Invitation

> **Subject:** Help me get Pitwall Guru onto Google Play
>
> Hi! I am building Pitwall Guru, a game where you predict the top 10 of every race
> and compete with friends in leagues. Before Google lets me publish it, at least 12
> people with an Android phone have to test it for 14 days in a row. Will you be one
> of them? It costs nothing, and you need to be 18 or over.
>
> 1. Send me the address of the Google account you use on your phone.
> 2. From 11 January, open this link on your phone and tap "Become a tester":
>    [opt-in link]
> 3. Install the app from the same page and create an account.
>
> **Please stay a tester and keep the app installed until I tell you we are done.**
> If you leave early, your 14 days start again.
>
> It takes a few minutes every two or three days. I will send you a short task each
> time. If something is odd, just reply with a screenshot.
>
> Thank you!

## Tasks to send

| Day | Task |
| --- | --- |
| 1 | Install, sign up, and join our league with this link: [invite link] |
| 3 | Make your season picks on Home |
| 5 | Predict the top 10 for the opener in Bahrain, and for the sprint |
| 7 | Add a bonus bet, then look at "How points work". Is it clear? |
| 9 | Start your own league and invite one person |
| 11 | Change your opener prediction. Look at your History and Profile |
| 13 | Tell me one thing you liked and one thing that annoyed you |
