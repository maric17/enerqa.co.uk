# AI chat: privacy wording to approve

**Draft, 31 December 2026. Not published and not legal advice.** The live Privacy Notice says "AI search is disabled" and promises an update before that changes. So the texts below must be approved and published before the chat is switched on.

The wording describes what the website really does. What needs a decision or a check by Enerqa is in part 4.

## 1. Privacy Notice

Replaces the section "AI search".

> ### AI answers
>
> The search page, and the chat bubble on the other pages, can answer your questions with artificial intelligence (AI). A computer writes these answers, not our staff, and they can be wrong. You choose whether to ask. Please do not enter confidential information, or personal details about yourself or anyone else.
>
> To answer, we send your question to OpenAI, the company that runs the AI model, together with up to six earlier questions and answers from the same conversation. We also send a random code, so that misuse can be linked to one visit and stopped. We do not send your name, your email address or your internet (IP) address. If an answer needs current information, OpenAI searches the web with words taken from your question.
>
> Our server keeps your conversation in its memory for up to 24 hours, or until you choose "Clear conversation". We do not save it in our database. If you type your question on the homepage or in the search at the top of a page, it becomes part of the page address and stays in your browser's history. OpenAI may keep questions and answers for up to 30 days to detect misuse, or longer if the law requires it or to protect its services or other people from harm. OpenAI does not use them to train its models.
>
> To limit misuse and costs, we keep a record of each question without its text: when it was asked, what it cost, how it ended and whether you found the answer helpful. For two days this record also contains codes made from your IP address and your visit, so that we can count questions per visitor. We delete the record after 90 days. Copies in our backups can remain longer.
>
> Our lawful basis is our legitimate interest in answering visitors' questions and in protecting this service. OpenAI may process the information outside the United Kingdom, including in the United States, under the data-protection terms of our contract with it.

## 2. Cookie Choices

A new paragraph at the end of "Essential storage".

> When you ask a question on the search page or in the chat bubble, a cookie named enerqa_chat links your follow-up questions to the same conversation. It lasts up to 24 hours. Your browser tab also keeps a copy of the conversation, so that it is still there when you reload the page or open another one. The copy is removed when you close the tab or choose "Clear conversation".

## 3. Terms of Use (optional, but a good idea)

A new sentence under "Using this website". It protects Enerqa if somebody relies on an answer.

> AI answers are general information. They are not professional advice, and they are not an offer or a commitment by Enerqa.

## 4. To check or decide before approval

- [ ] **Data sharing is switched off in the OpenAI account** (Settings → Organization → Data controls). If somebody switches it on, the sentence "does not use them to train its models" is false.
- [ ] **The contract with OpenAI:** which company signed it, and has it accepted OpenAI's data processing agreement? The last sentence of part 1 depends on both.
- [ ] **The lawful basis** ("legitimate interest") is confirmed by whoever advises Enerqa on data protection.
- [ ] **Backups:** decide how long database backups are kept. Then "can remain longer" can become a number.
- [ ] **The web server's log:** step 3 of the [runbook](../AI_SEARCH_RUNBOOK.md) keeps questions out of it. Without that step, a question typed on the homepage is stored there next to the visitor's IP address, and part 1 would be incomplete.
- [ ] **Hosting:** the same notice must name the current hosting. Suggested text, once the location is confirmed: "The website, its content database and its uploaded files are hosted on a server of DigitalOcean in Frankfurt, Germany."
- [ ] **Arabic:** the chat also works in Arabic, but the Arabic pages show the privacy notice in English. Visitors who ask in Arabic should be able to read it. The draft below can be the start.

## 5. Arabic draft of part 1

To be checked by a fluent reader. The live website does not show Arabic policy texts yet.

<div dir="rtl">

### إجابات الذكاء الاصطناعي

يمكن لصفحة البحث، ولنافذة المحادثة في الصفحات الأخرى، الإجابة عن أسئلتك باستخدام الذكاء الاصطناعي. يكتب هذه الإجابات برنامج حاسوبي لا موظفونا، وقد تكون خاطئة. ولك أن تختار استخدام هذه الميزة أو عدم استخدامها. ويُرجى عدم إدخال معلومات سرّية أو بيانات شخصية عنك أو عن أي شخص آخر.

للإجابة، نرسل سؤالك إلى شركة OpenAI التي تشغّل نموذج الذكاء الاصطناعي، مع ما يصل إلى ستة أسئلة سابقة وإجاباتها من المحادثة نفسها. ونرسل أيضاً رمزاً عشوائياً حتى يمكن ربط إساءة الاستخدام بزيارة واحدة وإيقافها. ولا نرسل اسمك ولا بريدك الإلكتروني ولا عنوان الإنترنت (IP) الخاص بك. وإذا احتاجت الإجابة إلى معلومات حديثة، تبحث OpenAI في الويب بكلمات مأخوذة من سؤالك.

يحتفظ خادمنا بمحادثتك في ذاكرته لمدة تصل إلى 24 ساعة، أو إلى أن تختار «امسح المحادثة». ولا نحفظها في قاعدة بياناتنا. وإذا كتبت سؤالك في الصفحة الرئيسية أو في البحث أعلى الصفحة، يصبح السؤال جزءاً من عنوان الصفحة ويبقى في سجل متصفحك. وقد تحتفظ OpenAI بالأسئلة والإجابات لمدة تصل إلى 30 يوماً لاكتشاف إساءة الاستخدام، أو لمدة أطول إذا اقتضى القانون ذلك أو لحماية خدماتها أو أشخاص آخرين من الضرر. ولا تستخدمها OpenAI لتدريب نماذجها.

للحد من إساءة الاستخدام ومن التكاليف، نحتفظ بسجل لكل سؤال من دون نصّه: وقت طرحه، وتكلفته، وكيف انتهى، وهل وجدت الإجابة مفيدة. ويتضمن هذا السجل لمدة يومين رموزاً مشتقة من عنوان الإنترنت الخاص بك ومن زيارتك، حتى نتمكن من عدّ الأسئلة لكل زائر. ونحذف السجل بعد 90 يوماً. وقد تبقى نسخ منه في نسخنا الاحتياطية مدة أطول.

أساسنا القانوني هو مصلحتنا المشروعة في الإجابة عن أسئلة الزوار وفي حماية هذه الخدمة. وقد تعالج OpenAI المعلومات خارج المملكة المتحدة، بما في ذلك في الولايات المتحدة، وفق شروط حماية البيانات الواردة في عقدنا معها.

</div>

## 6. How to publish

1. Open `/admin`, then Policies, then "Privacy Notice". Replace the section "AI search" with part 1.
2. Fill in "Approved by" and "Approval date", and set "Policy version" to **4**. Save. The website updates by itself.
3. Do the same for "Cookie Choices" with part 2, version **3**. If Enerqa wants part 3, also for "Terms of Use".
4. Open `/privacy` and `/cookie-choices` and read both once.
5. Switch the chat on directly afterwards, so that the notice is never wrong for long.
