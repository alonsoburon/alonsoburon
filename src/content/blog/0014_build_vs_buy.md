---
title: "Build vs. buy after code got cheap"
date: '2026-12-26'
description: 'Honestly, 95% of the time, you should just build it'
tags: []
---

For the last ten years the standard advice in software was simple: never build what you can buy. Pay the SaaS bill, keep your engineers on the "core product" and don't get cute. But that advice worked in a world where writing software was expensive. If a connector or an internal tool took two engineers three months to build, paying a vendor instead was a no-brainer. You were really paying to avoid hiring two more people.

Obviously the world has changed since.

I've been looking at the tools most companies still pay for, and a lot of them are basically CRUD apps, SQL wrappers, cron jobs, or data connectors with a decent UI and arbitrary features locked behind a higher tier.

There's also the fact that once paid, you end up using maybe 15% of the product, hating the rest, and writing ugly workarounds for everything the vendor won't build. You're paying a tax on your own growth for software that annoys your team.

With LLMs as good as they are today, I honestly don't see why you'd put up with that anymore.

An engineer who actually understands the problem can sit down and build the exact tool you need in a couple of days or hours without seat limits or bullshit support tickets. It saves you slow meetings with a sales rep and you can fix whatever you don't like with a prompt and a couple of minutes of your time.

People always bring up maintenance, and sure, maintenance can be a pain. Dumping 20,000 lines of slop into a repo that nobody understands just ties you to having that same slop-machine fix it, stepping right back into the shoes of the sales rep it replaced.

Wait though - were you *not* doing maintenance before? Because in every company I've seen, somebody is already maintaining the brittle Python scripts, email scrapers, and manual workarounds holding all those SaaS tools together anyway. A small, boring 500-line tool written for your exact use case is usually way easier to keep alive than fighting a general-purpose vendor product built to please ten thousand other customers.

There is one big catch, though, and I see companies walking straight into it right now. When building gets this cheap, everyone starts thinking they know what's best and spinning up their own little tools with Claude - a quick script here, a custom dashboard there, a workaround for their own corner of the business. Most of it is completely short-sighted. Six months later the company is full of ungoverned tools nobody else understands, each one pulling data slightly differently. Metrics split apart, and suddenly half of every meeting is spent arguing over whose numbers are right. Cheap code makes governance more important, not less. "Just build it" only works when a real team owns it for the whole company, not when every department is shipping shadow software

There is also maybe 5% of stuff I would never touch. Payment processing, tax compliance, email deliverability, auth primitives, raw cloud infrastructure. Anything where getting it slightly wrong turns into a legal or security mess and there's zero upside in being clever. I have no desire to spend my time debugging credit card disputes or figuring out why Gmail is sending our invoices to spam. Pay Stripe, rent some servers, move on.

Everything else is fair game now. Internal tools, data pipelines, connectors, admin panels, reporting layers, weird integrations with legacy ERPs - if you have a small team with great judgement and alignment with the business, just build what you need. You'll spend less money, move faster when the business changes, and actually own the thing you depend on.
