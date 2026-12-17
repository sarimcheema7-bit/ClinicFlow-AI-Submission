# ClinicFlow AI

A MERN appointment and queue management system for a fictional clinic in Islamabad. Patients request appointments, reception checks signed passes, doctors complete visits and the administrator records simulated cash payments. A staffing simulator compares waiting times without changing patient records.

[Live site](https://clinicflow-ai-university.vercel.app/) · [Walkthrough](docs/DEFENSE.md) · [Staffing experiment](docs/STAFFING.md) · [Access policy](docs/PRIVACY.md) · [Hosting](deploy/README.md)

## Run locally

Install Git, Node.js 24 with npm and Docker Desktop with Linux containers and Compose v2. Start Docker. In a fresh directory run the following.

~~~sh
git clone https://github.com/sarimcheema7-bit/ClinicFlow-AI-Submission.git
cd ClinicFlow-AI-Submission
npm ci
npm run setup
docker compose up -d mail
npm run demo
~~~

Open http://localhost:14100 and choose a fictional role under Quick tour. View captured notifications at http://localhost:18025. Setup creates local secrets once and refuses to overwrite an existing .env file. The initial run needs internet access to obtain packages, images and MongoDB. Keep the local instance private and use fictional data only. Ctrl+C stops the disposable database. Run `docker compose stop mail` to stop Mailpit. For persistent local storage use `docker compose up -d --build` instead of the separate mail and demo commands. Stop with `docker compose down`.

## Verification

Run `npm test`, `npm run build`, `npm run evaluate` and `node holdout.mjs`. For the local browser walkthrough, set CHROME to the Chromium executable path and run `npm run browser` with the demo running. Local API reference is at http://localhost:14100/api-docs/.

[Original evaluation](docs/EVALUATION.md) · [Fresh examples](docs/HOLDOUT.md) · [Regression results](docs/RETEST.md)

The local application uses an intent classifier and a mail sink. External AI, n8n and Chatwoot are optional integrations. Avoid real medical data. This repository is a standalone source snapshot, separate from the deployment history.

## Video and thumbnail

[Download the captioned walkthrough](https://raw.githubusercontent.com/sarimcheema7-bit/ClinicFlow-AI-Submission/main/media/ClinicFlow-Walkthrough.mp4)

![ClinicFlow AI staffing simulation](media/ClinicFlow-Thumbnail.png)
