## How to use it

Open Passalong on your PC and scan the QR code with your phone. You can also open the site on both devices and enter the eight-digit code from the other screen.

Approve the connection on your PC. Now you can send files or text in either direction. Keep both tabs open during the transfer and save any files you want to keep before closing the page.

The current limit is 100 MiB per file.

Live demo - https://passalongg.vercel.app/

## Homepage

![Project Screenshot](homepage.png)

## Where does the data go?

Files and text go directly between the two browsers over an encrypted WebRTC connection. The site doesn't store a copy.

PeerJS Cloud and Google's STUN server help the browsers connect. Those services can see network details like your IP address. Passalong doesn't use a relay, so if pairing fails, try putting both devices on the same Wi-Fi.

## Running it locally

From the project folder, run this with Python 3 installed.

```sh
python3 -m http.server 8000 --directory public
```

Open [localhost:8000](http://localhost:8000). The QR code only appears over HTTPS. To test locally, open a second tab and pair using the code.
