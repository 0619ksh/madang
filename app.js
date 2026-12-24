(() => {
    const form = document.querySelector("#book-search");
    const titleInput = document.querySelector("#search-title");
    const status = document.querySelector("#catalog-status");
    const list = document.querySelector("#book-list");
    const template = document.querySelector("#book-card");
    const won = new Intl.NumberFormat("ko-KR");
    const purchaseFeedback = document.querySelector("#purchase-feedback");
    const ordersPanel = document.querySelector("#my-orders");
    const ordersStatus = document.querySelector("#orders-status");
    const ordersList = document.querySelector("#orders-list");
    const orderTemplate = document.querySelector("#order-card");
    const orderDate = new Intl.DateTimeFormat("ko-KR", {
        dateStyle: "medium",
        timeStyle: "short",
    });
    let orderUserId = null;
    let orderAccessToken = null;
    let accountVersion = 0;
    let ordersRequest = 0;
    let purchasePending = false;    let activeRequest = 0;

    function showStatus(message, isError = false) {
        status.textContent = message;
        status.dataset.error = String(isError);
    }

    const projectUrl = window.MADANG_CONFIG?.SUPABASE_URL?.trim();
    const publishableKey = window.MADANG_CONFIG?.SUPABASE_PUBLISHABLE_KEY?.trim();

    let client;
    try {
        if (!projectUrl || projectUrl === "YOUR_SUPABASE_PROJECT_URL" ||
            !publishableKey?.startsWith("sb_publishable_")) {
            throw new Error("config.js에 Project URL과 Publishable key를 입력해 주세요.");
        }
        if (!window.supabase?.createClient) {
            throw new Error("Supabase SDK를 불러오지 못했습니다. 페이지를 새로고침해 주세요.");
        }
        client = window.supabase.createClient(projectUrl, publishableKey, {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true,
            },
        });
    } catch (error) {
        showStatus(error.message || "Supabase 연결 설정을 확인해 주세요.", true);
    }

    function setupAccount(auth) {
        const accountForm = document.querySelector("#account-form");
        const fields = document.querySelector("#account-fields");
        const emailInput = document.querySelector("#account-email");
        const passwordInput = document.querySelector("#account-password");
        const submit = document.querySelector("#account-submit");
        const switchMode = document.querySelector("#account-switch");
        const sessionPanel = document.querySelector("#account-session");
        const userLabel = document.querySelector("#account-user");
        const logout = document.querySelector("#account-logout");
        const accountStatus = document.querySelector("#account-status");
        const errorMessages = {
            invalid_credentials: "이메일 또는 비밀번호를 확인해 주세요.",
            email_not_confirmed: "이메일을 확인한 뒤 로그인해 주세요.",
            user_already_exists: "이미 가입된 이메일입니다. 로그인해 주세요.",
            weak_password: "비밀번호가 보안 요건을 충족하지 않습니다. 더 강한 비밀번호를 입력해 주세요.",
            over_request_rate_limit: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
            over_email_send_rate_limit: "이메일 발송 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
            signup_disabled: "현재 회원가입을 할 수 없습니다.",
        };
        let signedInSession = null;
        let signingOut = false;
        let signingUp = false;
        let busy = false;

        function showAccountStatus(message, isError = false) {
            accountStatus.textContent = message;
            accountStatus.dataset.error = String(isError);
        }

        function setBusy(value) {
            busy = value;
            fields.disabled = value;
            logout.disabled = value;
        }

        function setSignUp(value) {
            signingUp = value;
            submit.textContent = value ? "가입하기" : "로그인";
            switchMode.textContent = value ? "로그인으로 돌아가기" : "회원가입";
            passwordInput.autocomplete = value ? "new-password" : "current-password";
            passwordInput.value = "";
        }

        if (!auth) {
            showAccountStatus("회원 기능을 사용하려면 Supabase 연결 설정을 확인해 주세요.", true);
            return;
        }

        auth.onAuthStateChange((_event, session) => {
            signedInSession = session;
            if (!signingOut) setOrderSession(signedInSession);
            accountForm.hidden = Boolean(session);
            sessionPanel.hidden = !session;
            userLabel.textContent = session?.user?.email ?? "";
            setBusy(busy);
        });

        switchMode.addEventListener("click", () => {
            if (busy) return;
            setSignUp(!signingUp);
            showAccountStatus("");
        });

        accountForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (busy || fields.disabled) return;

            const credentials = {
                email: emailInput.value.trim(),
                password: passwordInput.value,
            };
            const action = signingUp ? "회원가입" : "로그인";
            setBusy(true);
            showAccountStatus(action + " 중입니다…");

            try {
                const { data, error } = signingUp
                    ? await auth.signUp(credentials)
                    : await auth.signInWithPassword(credentials);
                if (error) throw error;

                if (signingUp && !data.session) {
                    setSignUp(false);
                    showAccountStatus("가입 요청이 접수되었습니다. 받은 편지함에서 이메일을 확인한 뒤 로그인해 주세요.");
                } else {
                    if (!data.session) throw new Error("Missing session");
                    if (signingUp) setSignUp(false);
                    showAccountStatus(action + "이 완료되었습니다.");
                }
            } catch (error) {
                showAccountStatus(errorMessages[error?.code] ??
                    action + "에 실패했습니다. 잠시 후 다시 시도해 주세요.", true);
            } finally {
                passwordInput.value = "";
                setBusy(false);
            }
        });

        logout.addEventListener("click", async () => {
            if (busy || logout.disabled) return;
            setBusy(true);
            const signingOutUserId = signedInSession?.user?.id;
            signingOut = true;
            setOrderSession(null);
            showAccountStatus("로그아웃 중입니다…");

            try {
                const { error } = await auth.signOut({ scope: "local" });
                if (error) throw error;
                if (signedInSession?.user?.id === signingOutUserId) signedInSession = null;
                showAccountStatus("로그아웃되었습니다.");
            } catch (error) {
                showAccountStatus(errorMessages[error?.code] ??
                    "로그아웃에 실패했습니다. 잠시 후 다시 시도해 주세요.", true);
            } finally {
                signingOut = false;
                setOrderSession(signedInSession);
                setBusy(false);
            }
        });
    }

    function setFeedback(element, message, isError = false) {
        element.textContent = message;
        element.dataset.error = String(isError);
    }

    function formatWon(amount) {
        return won.format(amount) + "원";
    }

    function setOrderSession(session) {
        const userId = session?.user?.id ?? null;
        orderAccessToken = session?.access_token ?? null;
        if (userId === orderUserId) return;

        orderUserId = userId;
        const version = ++accountVersion;
        ++ordersRequest;
        ordersList.replaceChildren();
        ordersList.setAttribute("aria-busy", "false");
        ordersPanel.hidden = !userId;
        setFeedback(ordersStatus, "");
        setFeedback(purchaseFeedback, "");
        for (const feedback of list.querySelectorAll(".purchase-status")) {
            setFeedback(feedback, "");
        }

        if (userId) {
            setFeedback(ordersStatus, "주문을 불러오는 중입니다…");
            // Supabase Auth 이벤트 콜백이 끝난 뒤 조회를 시작합니다.
            setTimeout(() => {
                if (version === accountVersion) loadOrders();
            }, 0);
        }
    }

    async function loadOrders() {
        const userId = orderUserId;
        if (!userId) return;

        const request = ++ordersRequest;
        const cards = document.createDocumentFragment();
        let count = 0;
        ordersList.setAttribute("aria-busy", "true");
        setFeedback(ordersStatus, "주문을 불러오는 중입니다…");

        try {
            while (request === ordersRequest) {
                const { data, error } = await client.from("orders")
                    .select("book_title, quantity, unit_price, created_at")
                    .eq("user_id", userId)
                    .order("created_at", { ascending: false })
                    .order("id", { ascending: false })
                    .range(count, count + 99);
                if (error) throw error;
                if (request !== ordersRequest) return;
                if (data.length === 0) break;

                for (const order of data) {
                    const card = orderTemplate.content.cloneNode(true);
                    card.querySelector(".order-title").textContent = order.book_title;
                    card.querySelector(".order-quantity").textContent = "수량 " + order.quantity + "권";
                    card.querySelector(".order-unit-price").textContent = "단가 " + formatWon(order.unit_price);
                    card.querySelector(".order-total").textContent = "주문 금액 " +
                        formatWon(order.unit_price * order.quantity);
                    const date = card.querySelector(".order-date");
                    date.dateTime = order.created_at;
                    date.textContent = orderDate.format(new Date(order.created_at));
                    cards.append(card);
                }
                count += data.length;
            }

            ordersList.replaceChildren(cards);
            setFeedback(ordersStatus, count ? "주문 " + won.format(count) + "건" : "주문 내역이 없습니다.");
        } catch (error) {
            if (request !== ordersRequest) return;
            console.error("주문 조회 오류", error);
            setFeedback(ordersStatus, "주문을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.", true);
        } finally {
            if (request === ordersRequest) ordersList.setAttribute("aria-busy", "false");
        }
    }

    function setPurchasePending(value) {
        purchasePending = value;
        for (const button of list.querySelectorAll(".purchase-form button")) {
            button.disabled = value;
        }
    }

    async function purchaseBook(book, input, feedback) {
        if (purchasePending) return;
        if (!orderUserId || !orderAccessToken) {
            setFeedback(feedback, "모의 구매를 하려면 로그인해 주세요.", true);
            return;
        }

        const quantity = input.valueAsNumber;
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
            setFeedback(feedback, "수량은 1~10 사이의 정수로 입력해 주세요.", true);
            input.focus();
            return;
        }

        const version = accountVersion;
        const accessToken = orderAccessToken;
        if (!window.confirm([
            "도서: " + book.title,
            "수량: " + quantity + "권",
            "예상 금액: " + formatWon(book.price * quantity),
            "",
            "이 도서를 모의 구매하시겠습니까?",
        ].join("\n"))) return;

        function report(message, isError = false) {
            if (version === accountVersion) {
                setFeedback(feedback.isConnected ? feedback : purchaseFeedback, message, isError);
            }
        }

        setPurchasePending(true);
        report("모의 구매를 처리하고 있습니다…");

        try {
            const { data: orderId, error } = await client.rpc("purchase_book", {
                p_book_id: book.id,
                p_quantity: quantity,
            }).setHeader("Authorization", "Bearer " + accessToken);
            if (error) throw error;
            if (!Number.isInteger(orderId)) throw new Error("Missing order ID");
            if (version !== accountVersion) return;

            report("모의 구매가 완료되었습니다");
            loadOrders();
        } catch (error) {
            if (version !== accountVersion) return;
            console.error("모의 구매 오류", error);
            report("모의 구매를 완료하지 못했습니다. 내 주문을 확인해 주세요.", true);
        } finally {
            setPurchasePending(false);
        }
    }
    function renderBooks(books) {
        const cards = document.createDocumentFragment();

        for (const book of books) {
            const card = template.content.cloneNode(true);
            card.querySelector(".book-title").textContent = book.title;
            card.querySelector(".book-author").textContent = book.author;
            card.querySelector(".book-price").textContent = formatWon(book.price);
            const purchaseForm = card.querySelector(".purchase-form");
            const quantity = card.querySelector(".purchase-quantity");
            const feedback = card.querySelector(".purchase-status");
            purchaseForm.querySelector("button").disabled = purchasePending;
            purchaseForm.addEventListener("submit", (event) => {
                event.preventDefault();
                purchaseBook(book, quantity, feedback);
            });
            cards.append(card);
        }

        list.replaceChildren(cards);
    }

    async function loadBooks(searchTerm) {
        if (!client) return;

        const requestId = ++activeRequest;
        const books = [];
        let lastId = null;
        list.replaceChildren();
        list.setAttribute("aria-busy", "true");
        showStatus("도서를 불러오는 중입니다…");

        // %, _ 및 역슬래시는 제목에 들어 있는 일반 문자로 검색합니다.
        const pattern = searchTerm.replace(/[\\%_]/g, "\\$&").replace(/\*/g, "%");

        try {
            // Data API의 한 번에 반환하는 행 수 제한에 맞춰 ID 순으로 조회합니다.
            while (requestId === activeRequest) {
                let query = client.from("books")
                    .select("id, title, author, price")
                    .order("id", { ascending: true })
                    .limit(100);

                if (searchTerm) query = query.ilike("title", "%" + pattern + "%");
                if (lastId !== null) query = query.gt("id", lastId);

                const { data, error } = await query;
                if (error) throw error;
                if (requestId !== activeRequest) return;
                if (data.length === 0) break;

                for (const book of data) {
                    // Data API에서 와일드카드로 해석하는 *는 실제 제목에도 있는지 확인합니다.
                    if (!searchTerm.includes("*") ||
                        book.title.toLowerCase().includes(searchTerm.toLowerCase())) {
                        books.push(book);
                    }
                }
                lastId = data[data.length - 1].id;
            }

            renderBooks(books);
            if (books.length === 0) {
                showStatus(searchTerm ? "검색 결과가 없습니다." : "등록된 도서가 없습니다.");
            } else {
                showStatus(won.format(books.length) + "권");
            }
        } catch (error) {
            if (requestId === activeRequest) {
                console.error("도서 조회 오류", error);
                showStatus("도서를 불러오지 못했습니다. 잠시 후 다시 검색해 주세요.", true);
            }
        } finally {
            if (requestId === activeRequest) list.setAttribute("aria-busy", "false");
        }
    }

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        loadBooks(titleInput.value.trim());
    });

    form.addEventListener("reset", (event) => {
        event.preventDefault();
        titleInput.value = "";
        loadBooks("");
    });

    setupAccount(client?.auth);
    loadBooks("");
})();
