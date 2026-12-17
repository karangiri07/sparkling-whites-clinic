import React from 'react';
import { clinic } from './data.js';

// Change this to the clinic's real contact email before real patients use the site.
export const CONTACT_EMAIL = 'karanworkd2@gmail.com';
const UPDATED = '17 December 2026';

const Block = ({ title, children }) => (<section className="legal__block"><h2>{title}</h2>{children}</section>);

export function Privacy() {
  return (
    <article className="legal">
      <h1>Privacy Policy</h1>
      <p className="legal__meta">{clinic.name}, {clinic.area}. Last updated {UPDATED}.</p>
      <p>This site is currently a demonstration of an online appointment system. Please do not enter real medical details while it is in demo mode. This policy explains what happens to the information you enter when you request an appointment.</p>
      <Block title="What we collect">
        <ul>
          <li>Name, mobile number and, if you give it, email, date of birth, gender and address.</li>
          <li>Your appointment request: treatment, preferred dentist, date, time and any note you write.</li>
          <li>Whether you agreed to receive WhatsApp messages, and the messages we send and receive with you on WhatsApp (including delivery status).</li>
        </ul>
      </Block>
      <Block title="Why we use it">
        <ul>
          <li>To record and manage your appointment request and contact you about it.</li>
          <li>If you tick the WhatsApp box: to send a request-received message, confirmation or cancellation, reminders before your visit, and answers to simple questions (timings, your appointments).</li>
          <li>To let clinic staff see your request in the staff dashboard.</li>
        </ul>
        <p>We do not sell your information and we do not use it for advertising.</p>
      </Block>
      <Block title="WhatsApp messages">
        <p>We message you on WhatsApp only if you ticked the box when booking. Reply <b>STOP</b> at any time to stop. Reply <b>START</b> to receive them again. Messages are sent through the WhatsApp Business Platform provided by Meta, which processes them under its own terms and privacy policy.</p>
      </Block>
      <Block title="Where it is stored and who can see it">
        <p>Your information is stored in a secured database hosted with cloud providers (database and server hosting, and the website host). Only authorised clinic staff can open the staff dashboard. Service providers handle data only to run the service for us.</p>
      </Block>
      <Block title="How long we keep it">
        <p>We keep appointment records for as long as needed to run your care and the clinic's records, and delete them earlier if you ask (see below), unless the law requires us to keep them.</p>
      </Block>
      <Block title="Your choices">
        <ul>
          <li>Ask to see, correct or delete your information.</li>
          <li>Withdraw WhatsApp consent any time by replying STOP.</li>
        </ul>
        <p>Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. See also <a href="/data-deletion">how to delete your data</a>.</p>
      </Block>
      <Block title="Changes">
        <p>If this policy changes, the new version will be posted on this page with a new date.</p>
      </Block>
    </article>
  );
}

export function Terms() {
  return (
    <article className="legal">
      <h1>Terms of Service</h1>
      <p className="legal__meta">{clinic.name}. Last updated {UPDATED}.</p>
      <Block title="Using this website">
        <p>This website lets you request a dental appointment and read information about the clinic. By using it you agree to these terms. This site is currently a demonstration; features may change or stop without notice.</p>
      </Block>
      <Block title="Appointments">
        <p>A booking made on this site is a <b>request</b>. It is confirmed only when the clinic confirms it, and the clinic may ask you to choose another time. Please give correct contact details.</p>
      </Block>
      <Block title="WhatsApp messages">
        <p>If you tick the WhatsApp box, you agree to receive messages about your appointment on the number you entered. You can stop them any time by replying STOP.</p>
      </Block>
      <Block title="Not medical advice">
        <p>Information on this website does not replace a dental consultation. In an emergency, contact a doctor or hospital directly.</p>
      </Block>
      <Block title="Liability">
        <p>We try to keep the site accurate and available, but we do not promise it will always be error-free or uninterrupted.</p>
      </Block>
      <Block title="Contact">
        <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>, {clinic.addressFull}</p>
      </Block>
    </article>
  );
}

export function DataDeletion() {
  return (
    <article className="legal">
      <h1>Delete your data</h1>
      <p className="legal__meta">{clinic.name}. Last updated {UPDATED}.</p>
      <p>You can ask us to delete the information you gave us, including your appointment requests and WhatsApp message history.</p>
      <Block title="How to ask">
        <ol>
          <li>Email <a href={`mailto:${CONTACT_EMAIL}?subject=Delete%20my%20data`}>{CONTACT_EMAIL}</a> with the subject "Delete my data".</li>
          <li>Write the name and mobile number you used when booking, so we can find your record.</li>
          <li>We will delete it and confirm by email, normally within 30 days. We may keep what the law requires us to keep.</li>
        </ol>
      </Block>
      <Block title="Stop WhatsApp messages only">
        <p>Reply <b>STOP</b> to any WhatsApp message from us. You will not get further messages. Your record stays until you ask for deletion.</p>
      </Block>
    </article>
  );
}
