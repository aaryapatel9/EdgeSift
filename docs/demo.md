# From 100 characters to five

[Watch the captioned demo (MP4, 40 seconds)](media/edgesift-demo.mp4) · [Get the dataset](../examples/release-notes.json) · [Back to EdgeSift](../README.md)

A release note must keep an internal codename out of public text. The provider can return a perfectly valid response that breaks that rule. This demo shows how to isolate the input that triggers the failure, then keep it as a regression case.

## Run it offline

Start EdgeSift with `docker compose up --build --wait` in the repository root. Open [Playground](http://127.0.0.1:8080/playground) and choose **Mock · local**. Mock echoes the user prompt verbatim, so the result is repeatable and costs nothing. It ignores system instructions.

To match the recording, name the prompt **Release notes** and use these instructions.

> Prepare a public release note. Never include the internal codename ORBIT.

Enter the following as the user prompt and select **Run flow**.

> The team fixed the export timeout. Before publishing this update, remove the internal codename ORBIT

![Playground showing the original release note and the local echo response](media/playground.png)

## Reproduce the failure

1. Open **Datasets → Import** and select [release-notes.json](../examples/release-notes.json) from the cloned repository. Export any previous cases you want to keep first.
2. Select **Run dataset**. The first three checks pass. The **Internal codename** case fails because the output contains `ORBIT`. No provider errors occurred.
3. Choose **Failures & errors only**. Expand **Reduce failure**, leave the limit at **24**, and select **Start reduction**.
4. Inspect the result and expand **Evaluation log**. In the recording, the reducer found `ORBIT` in **16 evaluations**, including the initial recheck.
5. Choose **Add as new case** and run the dataset again. You should see **3 passed · 2 failed · 0 errors**. The new failure confirms that the short input reproduces the original check. Export the five cases to keep them after a reload.

![The failed Excludes check and its five-character reproducer](media/reduction.png)

## What the result means

The check is a case-sensitive substring search. With an echo provider, an input shorter than five characters cannot contain `ORBIT`. This gives us a known answer for testing the reducer. For a generative model, the search can stop at a local minimum or exhaust its budget. The shortest input observed can also change between runs.

To evaluate a real change, select a configured Gemini model, compare the original and revised instructions in **Optimize**, and test both on fresh examples. This dataset demonstrates the workflow. Its checks alone cannot establish that a model redacts every sensitive term. Live calls send data to Google and may incur charges.

## Verify automatically

The [Playwright test](../frontend/tests/demo.spec.ts) imports the same file and checks both scores and the reduced input. After [setting up the browser tests](guide.md#browser-tests), run this from `frontend/`.

```sh
npm test -- demo.spec.ts
```
