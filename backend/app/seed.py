from sqlalchemy.orm import Session

from app.models import (
    Application,
    AssessmentQuestion,
    CareerRole,
    Challenge,
    CodingQuestion,
    CompanyProfile,
    Domain,
    GamificationProfile,
    InstitutionProfile,
    Job,
    MarketSnapshot,
    Mentor,
    PeerGroup,
    PeerPost,
    PlatformConfig,
    ProjectAnalysisReport,
    Repository,
    Skill,
    SkillDependency,
    StudentProfile,
    User,
    UserConsent,
)
from app.security import hash_password
from app.services.agents_graph import run_multi_agent_analysis
from app.services.assessment_engine import record_skill_evidence
from app.services.ats_engine import compute_explainable_candidate_match
from app.services.credentials_service import issue_skill_passport
from app.services.github_analyzer import load_demo_fixture, run_static_code_inspection
from app.services.rag_service import ensure_public_market_docs, index_student_knowledge
from app.services.roadmap_service import generate_adaptive_roadmap

DOMAINS = [
    ("artificial-intelligence", "Artificial Intelligence", "LLMs, agents, search, reasoning, and applied AI systems.", "brain"),
    ("machine-learning", "Machine Learning", "Supervised/unsupervised learning, feature engineering, evaluation.", "cpu"),
    ("data-science", "Data Science", "Statistics, SQL, EDA, modeling, and business decision analytics.", "bar-chart"),
    ("full-stack-development", "Full-Stack Development", "End-to-end web apps combining APIs, DBs, and modern UIs.", "layers"),
    ("frontend-development", "Frontend Development", "React, TypeScript, accessibility, performance, and state.", "layout"),
    ("backend-development", "Backend Development", "FastAPI, REST/GraphQL APIs, concurrency, and architecture.", "server"),
    ("database-management", "Database Management", "SQL modeling, indexing, transactions, and query tuning.", "database"),
    ("cybersecurity", "Cybersecurity", "AppSec, OWASP, auth, cryptography, and threat modeling.", "shield"),
    ("cloud-computing", "Cloud Computing", "AWS/GCP/Azure infrastructure, serverless, and IAM.", "cloud"),
    ("devops", "DevOps", "Docker, CI/CD, observability, and deployment automation.", "git-branch"),
    ("mobile-app-development", "Mobile App Development", "Flutter, React Native, Android/iOS offline-first apps.", "smartphone"),
    ("programming-dsa", "Programming and Data Structures", "Algorithms, complexity analysis, and problem solving.", "code"),
    ("blockchain-development", "Blockchain Development", "Smart contracts, verifiable ledgers, and cryptographic proofs.", "link"),
    ("ui-ux-design", "UI/UX Design", "User research, wireframing, design systems, and accessibility.", "palette"),
    ("internet-of-things", "Internet of Things", "Embedded sensors, MQTT telemetry, and edge intelligence.", "radio"),
]

SKILLS = [
    ("python", "Python", "data-science", "language", "Core scripting, OOP, typing, and data/API ecosystems.", ["Data Scientist", "AI Engineer", "Backend Developer"]),
    ("sql", "SQL & Databases", "database-management", "data", "Joins, aggregations, window functions, schema design.", ["Data Scientist", "Backend Developer"]),
    ("git", "Git & Collaboration", "devops", "tooling", "Branching, PR reviews, commit hygiene.", ["All Roles"]),
    ("numpy", "NumPy", "data-science", "library", "Vectorized numerical computing and linear algebra.", ["Data Scientist", "ML Engineer"]),
    ("pandas", "Pandas", "data-science", "library", "Data cleaning, transformations, joins, and EDA.", ["Data Scientist"]),
    ("statistics", "Statistics & Probability", "data-science", "theory", "Hypothesis testing, distributions, confidence intervals.", ["Data Scientist"]),
    ("data-visualization", "Data Visualisation", "data-science", "analytics", "Matplotlib, Seaborn, Plotly, executive storytelling.", ["Data Scientist"]),
    ("scikit-learn", "Scikit-learn", "machine-learning", "library", "Pipelines, ColumnTransformer, cross-validation, metrics.", ["Data Scientist", "AI Engineer"]),
    ("machine-learning", "Machine Learning", "machine-learning", "core", "Supervised/unsupervised algorithms, bias-variance, tuning.", ["Data Scientist", "AI Engineer"]),
    ("deep-learning", "Deep Learning", "artificial-intelligence", "core", "Neural networks, PyTorch/TensorFlow, transformers.", ["AI Engineer"]),
    ("llm-ai", "LLMs & Agentic RAG", "artificial-intelligence", "core", "LangChain, LangGraph, embeddings, evals, prompt safety.", ["AI Engineer"]),
    ("dsa", "Data Structures & Algorithms", "programming-dsa", "core", "Arrays, hash maps, trees, graphs, DP, Big-O.", ["Backend Developer", "Full-Stack Developer"]),
    ("fastapi", "FastAPI & REST APIs", "backend-development", "framework", "Async APIs, Pydantic schemas, dependency injection.", ["Backend Developer", "Full-Stack Developer"]),
    ("typescript", "TypeScript", "frontend-development", "language", "Type-safe frontend & full-stack engineering.", ["Frontend Developer", "Full-Stack Developer"]),
    ("react", "React.js", "frontend-development", "framework", "Components, hooks, routing, TanStack Query, a11y.", ["Frontend Developer", "Full-Stack Developer"]),
    ("testing", "Automated Testing", "backend-development", "quality", "Unit/integration tests with pytest & Vitest.", ["Backend Developer", "Full-Stack Developer", "DevOps Engineer"]),
    ("security", "Application Security", "cybersecurity", "core", "Auth, JWT, RBAC, OWASP Top 10, cryptography.", ["Cybersecurity Analyst", "Backend Developer"]),
    ("docker", "Docker & Containers", "devops", "infra", "Multi-stage Dockerfiles, compose, reproducible builds.", ["DevOps Engineer", "Cloud Engineer"]),
    ("ci-cd", "CI/CD Pipelines", "devops", "infra", "GitHub Actions, automated test/lint/deploy workflows.", ["DevOps Engineer", "Cloud Engineer"]),
    ("aws", "AWS Cloud", "cloud-computing", "infra", "EC2, S3, IAM, RDS, serverless deployment.", ["Cloud Engineer", "DevOps Engineer"]),
]

SKILL_DEPS = [
    ("numpy", "python"),
    ("pandas", "numpy"),
    ("data-visualization", "pandas"),
    ("statistics", "python"),
    ("scikit-learn", "pandas"),
    ("machine-learning", "scikit-learn"),
    ("machine-learning", "statistics"),
    ("deep-learning", "machine-learning"),
    ("llm-ai", "deep-learning"),
    ("fastapi", "python"),
    ("testing", "python"),
    ("react", "typescript"),
    ("ci-cd", "git"),
    ("ci-cd", "testing"),
    ("docker", "git"),
    ("aws", "docker"),
    ("security", "fastapi"),
    ("dsa", "python"),
]

CAREER_ROLES = [
    ("data-scientist", "Data Scientist", "data-science", "Turn raw data into validated predictive models and business insights.", {"python": 80, "sql": 75, "pandas": 75, "statistics": 75, "machine-learning": 80, "data-visualization": 70}, "7 - 16 LPA", "very_high"),
    ("ai-engineer", "AI Engineer", "artificial-intelligence", "Build RAG pipelines, multi-agent systems, and production LLM apps.", {"python": 82, "machine-learning": 75, "deep-learning": 72, "llm-ai": 80, "fastapi": 70, "docker": 65}, "10 - 22 LPA", "very_high"),
    ("full-stack-developer", "Full-Stack Developer", "full-stack-development", "Deliver cohesive web applications spanning API, database, and UI.", {"typescript": 75, "react": 78, "python": 70, "fastapi": 75, "sql": 70, "testing": 68, "git": 70}, "6 - 15 LPA", "high"),
    ("backend-developer", "Backend Developer", "backend-development", "Engineer resilient APIs, databases, auth, and scalable services.", {"python": 80, "fastapi": 80, "sql": 78, "dsa": 72, "testing": 72, "security": 70, "docker": 65}, "7 - 16 LPA", "high"),
    ("frontend-developer", "Frontend Developer", "frontend-development", "Craft fast, accessible, responsive React & TypeScript interfaces.", {"typescript": 82, "react": 85, "git": 70, "testing": 68, "data-visualization": 60}, "6 - 14 LPA", "high"),
    ("cloud-engineer", "Cloud Engineer", "cloud-computing", "Design secure cloud infrastructure, storage, networking, and IaC.", {"aws": 80, "docker": 78, "ci-cd": 72, "security": 70, "python": 68}, "8 - 18 LPA", "high"),
    ("devops-engineer", "DevOps Engineer", "devops", "Automate CI/CD, containers, testing, monitoring, and reliability.", {"docker": 82, "ci-cd": 82, "git": 78, "aws": 75, "testing": 72, "security": 68}, "8 - 18 LPA", "high"),
    ("cybersecurity-analyst", "Cybersecurity Analyst", "cybersecurity", "Assess vulnerabilities, enforce OWASP controls, and defend systems.", {"security": 85, "python": 70, "sql": 65, "fastapi": 65, "docker": 65}, "7 - 16 LPA", "high"),
]

QUESTIONS = [
    {
        "skill_slug": "python",
        "domain_slug": "data-science",
        "difficulty": 1,
        "question_format": "technical",
        "correct_option": 1,
        "expected_keywords": ["immutable", "hashable", "dictionary", "key"],
        "rubric": "Tuples are immutable and can serve as dict keys when elements are hashable.",
        "translations": {
            "en": {
                "prompt": "Which Python data structure is immutable and can be used as a dictionary key (assuming its elements are hashable)?",
                "options": ["list", "tuple", "set", "dict"],
                "hint": "Think about hashability and immutability.",
            },
            "hi": {
                "prompt": "कौन-सा Python डेटा स्ट्रक्चर immutable है और डिक्शनरी की कुंजी (key) के रूप में उपयोग किया जा सकता है?",
                "options": ["list", "tuple", "set", "dict"],
                "hint": "Hashability और immutability के बारे में सोचें।",
            },
            "kn": {
                "prompt": "ಯಾವ Python ಡೇಟಾ ಸ್ಟ್ರಕ್ಚರ್ ಬದಲಾಯಿಸಲಾಗದ (immutable) ಮತ್ತು ಡಿಕ್ಷನರಿ ಕೀಯಾಗಿ ಬಳಸಬಹುದು?",
                "options": ["list", "tuple", "set", "dict"],
                "hint": "Hashability ಮತ್ತು immutability ನೆನಪಿಸಿಕೊಳ್ಳಿ.",
            },
        },
    },
    {
        "skill_slug": "sql",
        "domain_slug": "data-science",
        "difficulty": 2,
        "question_format": "technical",
        "correct_option": 2,
        "expected_keywords": ["left join", "unmatched", "null", "preserve"],
        "rubric": "LEFT JOIN keeps all rows from left table including those with zero matching right rows.",
        "translations": {
            "en": {
                "prompt": "You want every customer from `customers`, including those with zero rows in `support_tickets`. Which join preserves them?",
                "options": ["INNER JOIN", "RIGHT JOIN", "LEFT JOIN", "CROSS JOIN"],
                "hint": "Choose the join that retains unmatched rows from the primary table.",
            },
            "hi": {
                "prompt": "आपको `customers` तालिका के सभी ग्राहक चाहिए, जिनमें वे भी शामिल हों जिनका `support_tickets` में कोई रिकॉर्ड नहीं है। कौन-सा JOIN उपयोग करेंगे?",
                "options": ["INNER JOIN", "RIGHT JOIN", "LEFT JOIN", "CROSS JOIN"],
                "hint": "बाएँ टेबल के सभी रो को सुरक्षित रखने वाला JOIN चुनें।",
            },
            "kn": {
                "prompt": "`support_tickets` ನಲ್ಲಿ ಯಾವುದೇ ದಾಖಲೆ ಇಲ್ಲದ ಗ್ರಾಹಕರನ್ನೂ ಒಳಗೊಂಡು ಎಲ್ಲಾ `customers` ಪಡೆಯಲು ಯಾವ JOIN ಬಳಸುತ್ತೀರಿ?",
                "options": ["INNER JOIN", "RIGHT JOIN", "LEFT JOIN", "CROSS JOIN"],
                "hint": "ಎಡ ಕೋಷ್ಟಕದ ಎಲ್ಲಾ ಸಾಲುಗಳನ್ನು ಉಳಿಸುವ JOIN ಆಯ್ಕೆಮಾಡಿ.",
            },
        },
    },
    {
        "skill_slug": "machine-learning",
        "domain_slug": "data-science",
        "difficulty": 2,
        "question_format": "case_study",
        "correct_option": 1,
        "expected_keywords": ["leakage", "train", "pipeline", "test", "fit"],
        "rubric": "Fit scalers/imputers only on the training split to prevent data leakage.",
        "translations": {
            "en": {
                "prompt": "Fitting `StandardScaler` on the entire dataset BEFORE `train_test_split` causes which critical issue?",
                "options": ["Underfitting due to smaller variance", "Data leakage from test set statistics into training", "Automatic class balancing", "Faster inference latency"],
                "hint": "Consider what information crosses the train/test boundary.",
            },
            "hi": {
                "prompt": "`train_test_split` से पहले पूरे डेटासेट पर `StandardScaler` फिट करने से कौन-सी गंभीर समस्या होती है?",
                "options": ["कम वेरिएंस के कारण अंडरफिटिंग", "टेस्ट सेट की जानकारी लीक होना (Data leakage)", "स्वचालित क्लास बैलेंसिंग", "तेज़ इन्फरेंस"],
                "hint": "सोचें कि टेस्ट सेट के आंकड़े ट्रेनिंग में कैसे पहुँचते हैं।",
            },
            "kn": {
                "prompt": "`train_test_split` ಗೆ ಮುನ್ನ ಸಂಪೂರ್ಣ ಡೇಟಾದ ಮೇಲೆ `StandardScaler` ಫಿಟ್ ಮಾಡುವುದರಿಂದ ಯಾವ ಸಮಸ್ಯೆ ಉಂಟಾಗುತ್ತದೆ?",
                "options": ["ಅಂಡರ್‌ಫಿಟ್ಟಿಂಗ್", "ಟೆಸ್ಟ್ ಸೆಟ್‌ನಿಂದ ಡೇಟಾ ಲೀಕೇಜ್ (Data leakage)", "ಸ್ವಯಂಚಾಲಿತ ಕ್ಲಾಸ್ ಬ್ಯಾಲೆನ್ಸ್", "ವೇಗವಾದ ಇನ್ಫರೆನ್ಸ್"],
                "hint": "ಟ್ರೈನ್ ಮತ್ತು ಟೆಸ್ಟ್ ಗಡಿಯನ್ನು ಯಾವ ಮಾಹಿತಿ ದಾಟುತ್ತದೆ ಎಂದು ಯೋಚಿಸಿ.",
            },
        },
    },
    {
        "skill_slug": "machine-learning",
        "domain_slug": "data-science",
        "difficulty": 3,
        "question_format": "case_study",
        "correct_option": 2,
        "expected_keywords": ["imbalance", "precision", "recall", "f1", "roc"],
        "rubric": "Under 2% positive class imbalance, accuracy is misleading; prefer PR-AUC, Recall, Precision, F1.",
        "translations": {
            "en": {
                "prompt": "In a fraud detection dataset with only 1.5% positive fraud cases, which evaluation metric combination is most reliable?",
                "options": ["Overall Accuracy only", "Mean Squared Error", "Precision-Recall AUC, Recall, and F1-score", "R-squared"],
                "hint": "Predicting all zeros yields 98.5% accuracy.",
            },
            "hi": {
                "prompt": "केवल 1.5% फ्रॉड मामलों वाले असंतुलित डेटासेट में कौन-सा मूल्यांकन मेट्रिक सबसे विश्वसनीय है?",
                "options": ["केवल Accuracy", "Mean Squared Error", "Precision-Recall AUC, Recall और F1-score", "R-squared"],
                "hint": "सभी को 0 बताने पर भी 98.5% Accuracy मिलती है।",
            },
            "kn": {
                "prompt": "ಕೇವಲ 1.5% ವಂಚನೆ ಪ್ರಕರಣಗಳಿರುವ ಅಸಮತೋಲನ ಡೇಟಾಸೆಟ್‌ನಲ್ಲಿ ಯಾವ ಮೌಲ್ಯಮಾಪನ ಮಾನದಂಡ ಉತ್ತಮ?",
                "options": ["ಕೇವಲ Accuracy", "Mean Squared Error", "Precision-Recall AUC, Recall ಮತ್ತು F1-score", "R-squared"],
                "hint": "ಎಲ್ಲವನ್ನು 0 ಎಂದು ಊಹಿಸಿದರೂ 98.5% Accuracy ಬರುತ್ತದೆ.",
            },
        },
    },
    {
        "skill_slug": "pandas",
        "domain_slug": "data-science",
        "difficulty": 1,
        "question_format": "debugging",
        "correct_option": 0,
        "expected_keywords": ["division", "zero", "clip", "inf", "nan"],
        "rubric": "Clipping denominator or replacing 0 prevents inf/NaN.",
        "translations": {
            "en": {
                "prompt": "You compute `df['charges'] / df['tenure']` and suddenly get `inf` values. What is the cleanest fix?",
                "options": ["Guard against zero tenure with `.clip(lower=1)` or `np.where`", "Drop the entire charges column", "Convert the DataFrame to Python strings", "Increase batch size"],
                "hint": "Check what happens when denominator equals 0.",
            },
            "hi": {
                "prompt": "`df['charges'] / df['tenure']` निकालने पर `inf` मान आते हैं। सबसे साफ़ समाधान क्या है?",
                "options": ["`.clip(lower=1)` या `np.where` से शून्य विभाजन रोकें", "पूरा charges कॉलम हटा दें", "डेटा को स्ट्रिंग में बदलें", "बैच साइज बढ़ाएँ"],
                "hint": "हर (denominator) 0 होने पर क्या होता है?",
            },
            "kn": {
                "prompt": "`df['charges'] / df['tenure']` ಲೆಕ್ಕಾಚಾರದಲ್ಲಿ `inf` ಮೌಲ್ಯಗಳು ಬರುತ್ತವೆ. ಸರಿಯಾದ ಪರಿಹಾರವೇನು?",
                "options": ["`.clip(lower=1)` ಅಥವಾ `np.where` ಬಳಸಿ ಸೊನ್ನೆಯಿಂದ ಭಾಗಿಸುವುದನ್ನು ತಡೆಯಿರಿ", "charges ಕಾಲಮ್ ಅಳಿಸಿ", "ಸ್ಟ್ರಿಂಗ್ ಆಗಿ ಪರಿವರ್ತಿಸಿ", "ಬ್ಯಾಚ್ ಸೈಜ್ ಹೆಚ್ಚಿಸಿ"],
                "hint": "ಛೇದವು ಸೊನ್ನೆಯಾದಾಗ ಏನಾಗುತ್ತದೆ?",
            },
        },
    },
    {
        "skill_slug": "statistics",
        "domain_slug": "data-science",
        "difficulty": 2,
        "question_format": "technical",
        "correct_option": 1,
        "expected_keywords": ["p-value", "null", "hypothesis", "significance"],
        "rubric": "p-value measures probability of data as extreme under the null hypothesis, NOT probability H0 is true.",
        "translations": {
            "en": {
                "prompt": "In an A/B test, what does a p-value of 0.02 strictly mean?",
                "options": ["There is a 2% chance the new UI is better", "Assuming no true difference (H0), data this extreme occurs ~2% of the time", "The experiment is 98% bug-free", "Revenue will increase by 2%"],
                "hint": "Remember p-value conditions on the null hypothesis being true.",
            },
            "hi": {
                "prompt": "A/B टेस्ट में p-value = 0.02 का सही अर्थ क्या है?",
                "options": ["नया UI 2% बेहतर है", "यदि कोई वास्तविक अंतर नहीं है (H0), तो इतना चरम डेटा ~2% बार दिखेगा", "प्रयोग 98% बग-मुक्त है", "राजस्व 2% बढ़ेगा"],
                "hint": "p-value हमेशा null hypothesis (H0) को सही मानकर गणना की जाती है।",
            },
            "kn": {
                "prompt": "A/B ಪರೀಕ್ಷೆಯಲ್ಲಿ p-value = 0.02 ಎಂದರೆ ನಿಖರವಾಗಿ ಏನು?",
                "options": ["ಹೊಸ UI 2% ಉತ್ತಮವಾಗಿದೆ", "ಯಾವುದೇ ನಿಜವಾದ ವ್ಯತ್ಯಾಸ ಇಲ್ಲದಿದ್ದರೆ (H0), ಇಂತಹ ಫಲಿತಾಂಶ ~2% ಸಲ ಬರಬಹುದು", "ಪರೀಕ್ಷೆ 98% ದೋಷರಹಿತ", "ಆದಾಯ 2% ಹೆಚ್ಚಾಗುತ್ತದೆ"],
                "hint": "p-value ಯಾವಾಗಲೂ H0 ಸತ್ಯ ಎಂದು ಊಹಿಸಿ ಲೆಕ್ಕಹಾಕುತ್ತದೆ.",
            },
        },
    },
    {
        "skill_slug": "python",
        "domain_slug": "backend-development",
        "difficulty": 3,
        "question_format": "voice",
        "correct_option": None,
        "expected_keywords": ["try", "except", "timeout", "retry", "log", "fallback", "status", "database"],
        "rubric": "Good answers mention graceful exception handling, logging, timeouts/retries, and safe user responses.",
        "translations": {
            "en": {
                "prompt": "Explain (by typing or voice) how your Python/FastAPI service should behave if the PostgreSQL database times out during a request.",
                "options": [],
                "hint": "Cover timeouts, rollback, structured logging, HTTP 503, and avoiding secret leakage.",
            },
            "hi": {
                "prompt": "टाइप या वॉइस द्वारा समझाएँ कि यदि रिक्वेस्ट के दौरान PostgreSQL डेटाबेस टाइमआउट हो जाए तो आपकी Python/FastAPI सेवा को कैसे व्यवहार करना चाहिए?",
                "options": [],
                "hint": "Timeout, rollback, logging, और HTTP 503 का उल्लेख करें।",
            },
            "kn": {
                "prompt": "ವಿನಂತಿಯ ಸಮಯದಲ್ಲಿ PostgreSQL ಡೇಟಾಬೇಸ್ ಟೈಮ್‌ಔಟ್ ಆದರೆ ನಿಮ್ಮ Python/FastAPI ಸೇವೆ ಹೇಗೆ ವರ್ತಿಸಬೇಕು ಎಂದು ವಿವರಿಸಿ (ಟೈಪ್ ಅಥವಾ ಧ್ವನಿ).",
                "options": [],
                "hint": "Timeout, rollback, logging, ಮತ್ತು HTTP 503 ಕುರಿತು ಹೇಳಿ.",
            },
        },
    },
    {
        "skill_slug": "security",
        "domain_slug": "cybersecurity",
        "difficulty": 2,
        "question_format": "debugging",
        "correct_option": 0,
        "expected_keywords": ["parameterized", "injection", "bind", "orm"],
        "rubric": "Parameterized queries prevent SQL injection.",
        "translations": {
            "en": {
                "prompt": "How do you safely eliminate SQL injection risk from `cursor.execute(f\"SELECT * FROM users WHERE email='{email}'\")`?",
                "options": ["Use parameterized queries / ORM bindings", "Convert email to uppercase", "Hide the endpoint URL", "Base64 encode the email"],
                "hint": "Separate SQL syntax from user-supplied data.",
            },
            "hi": {
                "prompt": "SQL injection जोखिम को सुरक्षित रूप से कैसे समाप्त करें?",
                "options": ["Parameterized queries / ORM bindings उपयोग करें", "Email को uppercase में बदलें", "Endpoint URL छुपाएँ", "Base64 encode करें"],
                "hint": "SQL कोड और उपयोगकर्ता डेटा को अलग रखें।",
            },
            "kn": {
                "prompt": "SQL injection ಅಪಾಯವನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ತೆಗೆದುಹಾಕುವುದು ಹೇಗೆ?",
                "options": ["Parameterized queries / ORM bindings ಬಳಸಿ", "Email ಅನ್ನು uppercase ಮಾಡಿ", "URL ಮರೆಮಾಡಿ", "Base64 encode ಮಾಡಿ"],
                "hint": "SQL ಆಜ್ಞೆ ಮತ್ತು ಬಳಕೆದಾರರ ಡೇಟಾವನ್ನು ಪ್ರತ್ಯೇಕಿಸಿ.",
            },
        },
    },
]

CODING_QUESTIONS = [
    {
        "title": "Two Sum Indices",
        "domain_slug": "programming-dsa",
        "skill_slug": "dsa",
        "difficulty": "easy",
        "prompt": (
            "Read a target integer on line 1, and space-separated integers on line 2. "
            "Print the zero-based indices `i j` (i < j) of the two numbers that add up to `target`, "
            "separated by a single space. If no pair exists, print `-1`."
        ),
        "starter_code": {
            "python": (
                "target = int(input().strip())\n"
                "nums = list(map(int, input().strip().split()))\n\n"
                "seen = {}\n"
                "ans = None\n"
                "for i, val in enumerate(nums):\n"
                "    need = target - val\n"
                "    if need in seen:\n"
                "        ans = (seen[need], i)\n"
                "        break\n"
                "    seen[val] = i\n\n"
                "print(f\"{ans[0]} {ans[1]}\" if ans else \"-1\")\n"
            ),
            "c": "#include <stdio.h>\nint main() { /* Configure SANDBOX_URL for C execution */ return 0; }\n",
            "cpp": "#include <iostream>\nint main() { /* Configure SANDBOX_URL for C++ execution */ return 0; }\n",
            "java": "public class Main { public static void main(String[] args) { /* Configure SANDBOX_URL */ } }\n",
        },
        "test_cases": [
            {"stdin": "9\n2 7 11 15\n", "expected_stdout": "0 1", "is_hidden": False},
            {"stdin": "6\n3 2 4\n", "expected_stdout": "1 2", "is_hidden": False},
            {"stdin": "10\n1 2 3 4\n", "expected_stdout": "-1", "is_hidden": True},
        ],
    },
    {
        "title": "Customer Churn Risk Counter",
        "domain_slug": "data-science",
        "skill_slug": "python",
        "difficulty": "medium",
        "prompt": (
            "Given space-separated floating-point churn probabilities on line 1 and a threshold on line 2, "
            "print the count of customers strictly at or above the threshold (`>=`), followed by a space and "
            "the mean probability rounded to 2 decimals."
        ),
        "starter_code": {
            "python": (
                "probs = list(map(float, input().strip().split()))\n"
                "threshold = float(input().strip())\n"
                "high = sum(1 for p in probs if p >= threshold)\n"
                "mean_p = sum(probs) / len(probs)\n"
                "print(f\"{high} {mean_p:.2f}\")\n"
            ),
        },
        "test_cases": [
            {"stdin": "0.2 0.8 0.6 0.9\n0.6\n", "expected_stdout": "3 0.62", "is_hidden": False},
            {"stdin": "0.1 0.3 0.4\n0.5\n", "expected_stdout": "0 0.27", "is_hidden": True},
        ],
    },
]

MARKET_SNAPSHOTS = [
    {
        "domain_slug": "data-science",
        "role_slug": "data-scientist",
        "source": "SkillBridge Curated Benchmark (Aggregated Public Indian Tech JDs — Q4 2026 Snapshot)",
        "last_updated": "2026-12-01",
        "salary_range_inr": "7 - 16 LPA (Fresher / Jr.)",
        "open_roles_estimate": 14800,
        "emerging_tech": ["Agentic RAG", "Feature Stores", "Model Evaluation Evals", "DuckDB"],
        "demanded_skills": [
            {"skill": "Python", "slug": "python", "demand_pct": 94, "growth_yoy": "+12%", "avg_salary_lpa": 11.5},
            {"skill": "SQL", "slug": "sql", "demand_pct": 89, "growth_yoy": "+10%", "avg_salary_lpa": 10.8},
            {"skill": "Machine Learning", "slug": "machine-learning", "demand_pct": 84, "growth_yoy": "+18%", "avg_salary_lpa": 13.2},
            {"skill": "Pandas", "slug": "pandas", "demand_pct": 78, "growth_yoy": "+8%", "avg_salary_lpa": 10.5},
            {"skill": "Statistics", "slug": "statistics", "demand_pct": 74, "growth_yoy": "+9%", "avg_salary_lpa": 11.0},
            {"skill": "Docker", "slug": "docker", "demand_pct": 58, "growth_yoy": "+29%", "avg_salary_lpa": 14.1},
        ],
    },
    {
        "domain_slug": "artificial-intelligence",
        "role_slug": "ai-engineer",
        "source": "SkillBridge Curated Benchmark (Aggregated Public Indian Tech JDs — Q4 2026 Snapshot)",
        "last_updated": "2026-12-01",
        "salary_range_inr": "10 - 22 LPA",
        "open_roles_estimate": 11200,
        "emerging_tech": ["LangGraph Workflows", "MCP Tooling", "Small Language Models", "Guardrails"],
        "demanded_skills": [
            {"skill": "Python", "slug": "python", "demand_pct": 96, "growth_yoy": "+15%", "avg_salary_lpa": 14.5},
            {"skill": "LLMs & RAG", "slug": "llm-ai", "demand_pct": 88, "growth_yoy": "+64%", "avg_salary_lpa": 17.8},
            {"skill": "FastAPI", "slug": "fastapi", "demand_pct": 72, "growth_yoy": "+34%", "avg_salary_lpa": 15.2},
            {"skill": "Docker", "slug": "docker", "demand_pct": 70, "growth_yoy": "+27%", "avg_salary_lpa": 16.0},
            {"skill": "Deep Learning", "slug": "deep-learning", "demand_pct": 66, "growth_yoy": "+22%", "avg_salary_lpa": 16.4},
        ],
    },
    {
        "domain_slug": "full-stack-development",
        "role_slug": "full-stack-developer",
        "source": "SkillBridge Curated Benchmark (Aggregated Public Indian Tech JDs — Q4 2026 Snapshot)",
        "last_updated": "2026-12-01",
        "salary_range_inr": "6 - 15 LPA",
        "open_roles_estimate": 22400,
        "emerging_tech": ["TypeScript Strict Mode", "Edge APIs", "WebSockets", "AI-Assisted Testing"],
        "demanded_skills": [
            {"skill": "React", "slug": "react", "demand_pct": 86, "growth_yoy": "+11%", "avg_salary_lpa": 10.2},
            {"skill": "TypeScript", "slug": "typescript", "demand_pct": 82, "growth_yoy": "+24%", "avg_salary_lpa": 11.4},
            {"skill": "SQL", "slug": "sql", "demand_pct": 79, "growth_yoy": "+7%", "avg_salary_lpa": 10.0},
            {"skill": "Automated Testing", "slug": "testing", "demand_pct": 64, "growth_yoy": "+19%", "avg_salary_lpa": 12.1},
            {"skill": "Docker", "slug": "docker", "demand_pct": 61, "growth_yoy": "+25%", "avg_salary_lpa": 12.6},
        ],
    },
]


def _seed_analyzed_repo(db: Session, student: User, fixture_key: str, repo_url: str):
    repo_data = load_demo_fixture(fixture_key)
    static_m = run_static_code_inspection(repo_data)
    repo = Repository(
        student_id=student.id,
        name=repo_data["name"],
        repo_url=repo_url,
        source_type="local_demo_fixture",
        description=repo_data["description"],
        language_breakdown=static_m.get("language_breakdown", {}),
        file_count=static_m.get("total_files", 0),
        file_tree=repo_data.get("file_tree", []),
        commit_count=repo_data.get("commit_count", 0),
        sampled_files={k: v[:2500] for k, v in list(repo_data.get("files", {}).items())[:8]},
    )
    db.add(repo)
    db.flush()
    state = run_multi_agent_analysis(repo_name=repo.name, static_metrics=static_m)
    report = ProjectAnalysisReport(
        repository_id=repo.id,
        student_id=student.id,
        analysis_type="github",
        title=repo.name,
        source_type="local_demo_fixture",
        provider_used=state.get("provider_used", "deterministic_evidence_engine"),
        overall_score=state.get("overall_score", 0.0),
        scores_breakdown=state.get("scores", {}),
        tech_stack=state.get("tech_stack", []),
        strengths=state.get("strengths", []),
        weaknesses=state.get("weaknesses", []),
        improvements=state.get("improvements", []),
        extracted_skills=state.get("extracted_skills", []),
        agent_trace=state.get("agent_trace", []),
        unverified_items=state.get("unverified_items", []),
        evidence_snippets=static_m.get("evidence_snippets", []),
    )
    db.add(report)
    db.flush()
    for sk in state.get("extracted_skills", []):
        record_skill_evidence(
            db, student.id, sk["skill_slug"], "github_analysis", f"report:{report.id}",
            sk["score"], sk.get("confidence", 0.65),
            f"[{repo.name}] {sk.get('evidence', '')}",
            verified=True,
        )


def seed_database(db: Session):
    if db.query(Domain).count() == 0:
        for slug, name, desc, icon in DOMAINS:
            db.add(Domain(slug=slug, name=name, description=desc, icon=icon))
        db.commit()

    if db.query(Skill).count() == 0:
        for slug, name, dom, cat, desc, unlocks in SKILLS:
            db.add(Skill(slug=slug, name=name, domain_slug=dom, category=cat, description=desc, career_unlocks=unlocks))
        db.commit()
        for sk, pre in SKILL_DEPS:
            db.add(SkillDependency(skill_slug=sk, prerequisite_slug=pre))
        db.commit()

    if db.query(CareerRole).count() == 0:
        for slug, title, dom, desc, reqs, sal, demand in CAREER_ROLES:
            db.add(CareerRole(slug=slug, title=title, domain_slug=dom, description=desc, required_skills=reqs, salary_range_inr=sal, demand_level=demand))
        db.commit()

    if db.query(AssessmentQuestion).count() == 0:
        for q in QUESTIONS:
            db.add(AssessmentQuestion(**q))
        db.commit()

    if db.query(CodingQuestion).count() == 0:
        for cq in CODING_QUESTIONS:
            db.add(CodingQuestion(**cq))
        db.commit()

    if db.query(MarketSnapshot).count() == 0:
        for ms in MARKET_SNAPSHOTS:
            db.add(MarketSnapshot(**ms))
        db.commit()

    if db.query(PlatformConfig).count() == 0:
        db.add(PlatformConfig(key="default_matching_weights", value={
            "verified_skills": 0.35, "practical_assessment": 0.25, "project_evidence": 0.15,
            "resume_compatibility": 0.10, "communication_skills": 0.10, "education_eligibility": 0.05,
        }))
        db.add(PlatformConfig(key="fairness_policy", value={
            "blind_screening_recommended": True,
            "accent_penalty_disabled": True,
            "college_reputation_excluded": True,
            "human_review_required": True,
        }))
        db.commit()

    if db.query(User).count() > 0:
        return

    # --- Fictional Demo Accounts ---
    pw = hash_password("DemoPass123!")

    ananya = User(full_name="Ananya Verma (Demo)", email="ananya@demo.skillbridge.ai", password_hash=pw, role="student", preferred_language="en")
    rohan = User(full_name="Rohan Kulkarni (Demo)", email="rohan@demo.skillbridge.ai", password_hash=pw, role="student", preferred_language="en")
    kavya = User(full_name="Kavya Nair (Demo)", email="kavya@demo.skillbridge.ai", password_hash=pw, role="student", preferred_language="en")
    recruiter = User(full_name="Priya Mehta (Recruiter)", email="recruiter@demo.skillbridge.ai", password_hash=pw, role="recruiter", preferred_language="en")
    admin = User(full_name="Dr. Arjun Rao (Admin)", email="admin@demo.skillbridge.ai", password_hash=pw, role="admin", preferred_language="en")
    db.add_all([ananya, rohan, kavya, recruiter, admin])
    db.flush()

    for u in (ananya, rohan, kavya, recruiter, admin):
        db.add(UserConsent(user_id=u.id))

    db.add(StudentProfile(
        user_id=ananya.id,
        headline="Aspiring Data Scientist · Building leak-free ML & SQL pipelines",
        bio="Final-year learner proving skills through real code, SQL analytics, and verifiable project defences.",
        college="Regional Engineering College (Tier-3 Fictional)",
        department="Data Science",
        graduation_year=2026,
        cgpa=7.4,
        location="Mysuru, Karnataka",
        primary_domain="data-science",
        secondary_domains=["machine-learning", "artificial-intelligence"],
        experience_level="intermediate",
        preferred_languages=["Python", "SQL"],
        career_interests=["Churn Modeling", "Applied NLP", "Decision Analytics"],
        target_job_roles=["Data Scientist", "AI Engineer"],
        learning_goals="Move from ML prototypes to deployed, tested Data Science pipelines.",
        onboarding_completed=True,
        github_url="demo://skillbridge-demo/customer-churn-ml-pipeline",
        kaggle_url="https://kaggle.com/demo-ananya-verma",
    ))
    db.add(StudentProfile(
        user_id=rohan.id,
        headline="Backend & Full-Stack Builder · FastAPI + React",
        college="OpenTech Institute (Fictional)",
        department="Computer Science",
        graduation_year=2026,
        cgpa=6.9,
        location="Pune, Maharashtra",
        primary_domain="full-stack-development",
        secondary_domains=["backend-development", "devops"],
        experience_level="intermediate",
        preferred_languages=["Python", "TypeScript"],
        target_job_roles=["Full-Stack Developer", "Backend Developer"],
        onboarding_completed=True,
        github_url="demo://skillbridge-demo/taskflow-fastapi-react",
    ))
    db.add(StudentProfile(
        user_id=kavya.id,
        headline="ML & Analytics Explorer · Statistics + Python",
        college="Coastal Tech College (Fictional)",
        department="Information Science",
        graduation_year=2027,
        cgpa=8.1,
        location="Mangaluru, Karnataka",
        primary_domain="machine-learning",
        secondary_domains=["data-science"],
        experience_level="beginner",
        preferred_languages=["Python", "SQL"],
        target_job_roles=["Data Scientist"],
        onboarding_completed=True,
    ))

    comp = CompanyProfile(
        user_id=recruiter.id,
        company_name="DataPulse Labs (Fictional)",
        industry="AI & Analytics SaaS",
        website="https://datapulse.example",
        location="Bengaluru, India",
        description="Hires purely on verified ability, shipped repos, and practical problem-solving.",
        company_size="50-200",
        is_verified=True,
    )
    db.add(comp)
    db.add(InstitutionProfile(user_id=admin.id, institution_name="VidyaTech Institute of Engineering (Fictional)", city="Bengaluru"))
    db.flush()

    db.add(GamificationProfile(student_id=ananya.id, xp=340, level=2, streak_days=6, badges=[{"name": "Pathfinder", "earned_at": "2026-12-14", "reason": "Completed onboarding"}, {"name": "Code Evidence Builder", "earned_at": "2026-12-18", "reason": "Analyzed repository"}]))
    db.add(GamificationProfile(student_id=rohan.id, xp=290, level=2, streak_days=4, badges=[{"name": "Pathfinder", "earned_at": "2026-12-15", "reason": "Completed onboarding"}]))
    db.add(GamificationProfile(student_id=kavya.id, xp=190, level=1, streak_days=3, badges=[]))

    # Run REAL multi-agent LangGraph analyses on bundled source fixtures so DB has genuine evidence!
    _seed_analyzed_repo(db, ananya, "churn_ml_pipeline", "demo://skillbridge-demo/customer-churn-ml-pipeline")
    _seed_analyzed_repo(db, rohan, "taskflow_fastapi", "demo://skillbridge-demo/taskflow-fastapi-react")
    record_skill_evidence(db, ananya.id, "statistics", "assessment", "seed:stats-check", 64.0, 0.62, "Initial diagnostic check in hypothesis testing and A/B experiments.")
    record_skill_evidence(db, kavya.id, "python", "assessment", "seed:py-check", 78.0, 0.66, "Diagnostic Python fundamentals check.")
    record_skill_evidence(db, kavya.id, "pandas", "kaggle_analysis", "seed:kg-eda", 72.0, 0.65, "EDA notebook inspection with clean aggregations.")

    # Jobs & Opportunities
    j1 = Job(
        company_id=comp.id, recruiter_user_id=recruiter.id,
        title="Junior Data Scientist", opportunity_type="job",
        domain_slug="data-science", role_slug="data-scientist",
        location="Bengaluru / Hybrid", work_mode="hybrid", stipend_or_salary="8 - 14 LPA",
        description="Build customer churn, LTV, and retention models in Python/SQL. We evaluate verified repos and practical problem-solving first — no college pedigree filter.",
        required_skills={"python": 75, "sql": 70, "pandas": 70, "machine-learning": 75, "statistics": 70},
        nice_to_have_skills=["docker", "data-visualization"],
        blind_screening_default=True,
    )
    j2 = Job(
        company_id=comp.id, recruiter_user_id=recruiter.id,
        title="Applied AI / RAG Engineer Intern", opportunity_type="internship",
        domain_slug="artificial-intelligence", role_slug="ai-engineer",
        location="Remote (India)", work_mode="remote", stipend_or_salary="₹35,000 / month",
        description="Ship multi-agent LangGraph tools, evaluation harnesses, and FastAPI backends with strong prompt-safety practices.",
        required_skills={"python": 78, "fastapi": 70, "llm-ai": 70, "docker": 65},
        nice_to_have_skills=["testing", "deep-learning"],
        blind_screening_default=True,
    )
    j3 = Job(
        company_id=comp.id, recruiter_user_id=recruiter.id,
        title="Full-Stack Product Engineer", opportunity_type="job",
        domain_slug="full-stack-development", role_slug="full-stack-developer",
        location="Bengaluru / Remote", work_mode="remote", stipend_or_salary="9 - 15 LPA",
        description="Build responsive React + TypeScript interfaces backed by FastAPI and PostgreSQL.",
        required_skills={"react": 75, "typescript": 72, "fastapi": 72, "python": 70, "sql": 65},
        blind_screening_default=True,
    )
    db.add_all([j1, j2, j3])
    db.flush()

    m_ananya = compute_explainable_candidate_match(db, j1, ananya.id)
    db.add(Application(job_id=j1.id, student_id=ananya.id, stage="screened", match_score=m_ananya["total_score"], match_breakdown=m_ananya))

    # Challenges
    db.add_all([
        Challenge(
            company_id=comp.id,
            title="Build a Leak-Free Churn Prediction API",
            domain_slug="data-science",
            difficulty="intermediate",
            description="Train a reproducible Scikit-learn churn model inside a ColumnTransformer Pipeline and serve predictions via a tested FastAPI endpoint.",
            deliverables=["GitHub repo with src/ & tests/", "README with F1/ROC-AUC metrics", "Input validation tests"],
            skill_tags=["python", "machine-learning", "fastapi", "testing"],
            reward_xp=300,
            prize_label="Fast-Track Interview + Verified Badge",
            deadline="2027-02-15",
        ),
        Challenge(
            company_id=comp.id,
            title="Secure JWT Auth & RBAC Starter Service",
            domain_slug="cybersecurity",
            difficulty="intermediate",
            description="Design a FastAPI auth microservice with bcrypt hashing, short-lived JWTs, role guards, and automated OWASP regression tests.",
            deliverables=["Threat model markdown", "Passing pytest suite", "No hardcoded secrets"],
            skill_tags=["security", "fastapi", "testing", "python"],
            reward_xp=280,
            prize_label="Verified AppSec Credential",
            deadline="2027-02-28",
        ),
    ])

    # Mentors & Peers
    db.add_all([
        Mentor(full_name="Meera Krishnan", role_title="Staff Data Scientist", company="FinGrid Analytics", domains=["data-science", "machine-learning"], skills=["python", "sql", "machine-learning", "statistics"], bio="Mentors tier-2/3 students transitioning into applied Data Science through shipped projects.", availability="Saturdays · 2 slots"),
        Mentor(full_name="Siddharth Bose", role_title="Principal AI Engineer", company="VectorForge AI", domains=["artificial-intelligence", "backend-development"], skills=["llm-ai", "fastapi", "docker", "python"], bio="Reviews RAG architectures, LangGraph agents, and production ML deployment.", availability="Sundays · 3 slots"),
        Mentor(full_name="Neha Joshi", role_title="Lead Frontend Architect", company="CloudScale UI", domains=["full-stack-development", "frontend-development"], skills=["react", "typescript", "testing"], bio="Focuses on accessible React design systems and clean API integration.", availability="Weekdays evening · 1 slot"),
    ])
    g1 = PeerGroup(name="Data Science Builders Guild", domain_slug="data-science", description="Weekly Kaggle notebook reviews, SQL challenges, and mock project vivas.", member_count=18, needed_skills=["sql", "statistics", "docker"])
    g2 = PeerGroup(name="Full-Stack Ship Club", domain_slug="full-stack-development", description="Pair-programming React + FastAPI apps with real pytest & Vitest CI.", member_count=24, needed_skills=["react", "fastapi", "testing"])
    db.add_all([g1, g2])
    db.flush()
    db.add(PeerPost(author_id=rohan.id, author_name=rohan.full_name, group_id=g2.id, post_type="code_review", title="Review my FastAPI exception handler pattern?", content="Looking for feedback on how I map SQLAlchemy IntegrityError to clean 409 JSON responses without leaking table names.", tags=["fastapi", "error-handling"]))
    db.add(PeerPost(author_id=ananya.id, author_name=ananya.full_name, group_id=g1.id, post_type="team_call", title="Teammate needed for Churn API Proof-of-Work challenge", content="I have the leak-free ColumnTransformer pipeline & pytest suite done. Looking for someone strong in Docker or React dashboarding!", tags=["data-science", "docker", "team"]))

    # Roadmap + Verifiable Credential + RAG Index
    generate_adaptive_roadmap(db, ananya.id, "data-scientist", duration_weeks=4)
    issue_skill_passport(db, ananya, title="SkillBridge Verified Skill Passport — Data Science")
    ensure_public_market_docs(db)
    index_student_knowledge(db, ananya.id)
    db.commit()
