
export default {
  async scheduled(controller, env, ctx) {
    console.log("TeamMail scheduled email worker started.");

    const apiUrl = env.TEAMMAIL_API_URL;
    const workerSecret = env.TEAMMAIL_WORKER_SECRET;

    if (!apiUrl || !workerSecret) {
      console.error("Missing backend URL or worker secret.");
      return;
    }

    try {
      const response = await fetch(
        `${apiUrl}/api/emails/process-scheduled`,
        {
          method: "POST",
          headers: {
            "X-Worker-Secret": workerSecret,
            "Content-Type": "application/json",
          },
        }
      );

      const result = await response.text();

      if (!response.ok) {
        console.error(
          "Backend processing failed:",
          response.status,
          result
        );
        return;
      }

      console.log("Scheduled emails processed:", result);
    } catch (error) {
      console.error("Worker request failed:", error);
    }
  },
};
