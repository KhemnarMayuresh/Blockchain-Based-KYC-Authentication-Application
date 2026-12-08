require("dotenv").config();
const { createApp } = require("./app");

const PORT = Number(process.env.PORT || 4000);
const app = createApp();

app.listen(PORT, () => {
  console.log(`KYC Gateway Server listening on http://localhost:${PORT}`);
});
