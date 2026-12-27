// Root Jenkinsfile — Orchestrator that discovers & runs each module's individual Jenkinsfile
// Repository layout examples supported:
//   backend/config-server/Jenkinsfile
//   backend/discovery-server/Jenkinsfile
//   backend/api-gateway/Jenkinsfile
//   frontend/Jenkinsfile
//   (or any <module>/Jenkinsfile up to MAX_SEARCH_DEPTH)
//
// Jenkins job setup:
//   - Type: Pipeline
//   - Trigger: GitHub hook trigger for GITScm polling
//   - Pipeline Definition: Pipeline script from SCM (Git, Branch: */main, Script Path: Jenkinsfile)
//
// Execution modes (set EXECUTION_MODE below or via build parameter):
//   - LOAD (default): Dynamically runs each module's Jenkinsfile via `load` inside `dir(moduleDir)`.
//                     IMPORTANT: Child Jenkinsfiles executed with `load` must NOT contain a
//                     top-level `pipeline { ... }` block (Jenkins allows only one per run).
//                     Use scripted stages like `stage('Build') { sh '...' }` inside child files.
//   - JOB:            Triggers an existing dedicated Jenkins Pipeline job per module via `build job:`.
//                     Use this mode if each module's Jenkinsfile is a full Declarative `pipeline { ... }`.
//
// Debian host-only files verified before module execution (never committed to GitHub):
//   /etc/app-config/backend.env
//   /etc/app-config/frontend.env
//   /etc/app-config/spring-cloud-config/
//   /opt/apps/deployment/docker-compose.yml

pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        timestamps()
        timeout(time: 60, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '10'))
        skipDefaultCheckout(true)
    }

    parameters {
        choice(
                name: 'EXECUTION_MODE',
                choices: ['LOAD', 'JOB'],
                description: 'LOAD: execute each module Jenkinsfile via load() (scripted child files). JOB: trigger a separate Jenkins job per module (Declarative child files).'
        )
        booleanParam(
                name: 'FORCE_FULL_BUILD',
                defaultValue: false,
                description: 'Run every discovered module Jenkinsfile regardless of changed paths.'
        )
        booleanParam(
                name: 'NO_CACHE_BUILD',
                defaultValue: false,
                description: 'Export NO_CACHE_BUILD=true for child Jenkinsfiles to pass --no-cache to Docker builds.'
        )
        booleanParam(
                name: 'FAIL_FAST',
                defaultValue: true,
                description: 'Stop immediately if a module Jenkinsfile fails (recommended for Spring Cloud startup order).'
        )
        string(
                name: 'TARGET_MODULES',
                defaultValue: '',
                description: 'Optional comma-separated module folders to run (e.g., backend/api-gateway,frontend). Overrides change detection when set.'
        )
    }

    environment {
        // Discovery settings
        // Folder depth where module Jenkinsfiles live (2 = <module>/Jenkinsfile, 3 = backend/<svc>/Jenkinsfile, 4 = frontend/packages/<pkg>/Jenkinsfile)
        MAX_SEARCH_DEPTH = '4'
        MODULE_FILENAME  = 'Jenkinsfile'

        // Optional comma-separated execution priority (listed modules run first in this exact order;
        // any other discovered modules run afterwards in alphabetical order)
        MODULE_ORDER = 'backend/config-server,backend/discovery-server,backend,backend/api-gateway,frontend'

        // Used only when EXECUTION_MODE == 'JOB' (maps 'backend/api-gateway' -> '<CHILD_JOB_PREFIX>backend-api-gateway')
        CHILD_JOB_PREFIX = 'app-'

        // Debian host-only configuration & deployment paths exported to every child Jenkinsfile
        CONFIG_DIR           = '/etc/app-config'
        BACKEND_ENV_FILE     = '/etc/app-config/backend.env'
        FRONTEND_ENV_FILE    = '/etc/app-config/frontend.env'
        SPRING_CONFIG_DIR    = '/etc/app-config/spring-cloud-config'
        DEPLOY_DIR           = '/opt/apps/deployment'
        COMPOSE_FILE         = '/opt/apps/deployment/docker-compose.yml'
        IMAGE_TAGS_FILE      = '/opt/apps/deployment/image-tags.env'
        COMPOSE_PROJECT_NAME = 'monorepo-app'
        DEPLOY_WAIT_TIMEOUT  = '180'

        // BuildKit defaults available to all module Docker builds
        DOCKER_BUILDKIT          = '1'
        COMPOSE_DOCKER_CLI_BUILD = '1'
    }

    stages {
        stage('Checkout SCM') {
            steps {
                script {
                    def scmVars = checkout scm
                    env.CURRENT_COMMIT      = scmVars.GIT_COMMIT ?: ''
                    env.PREV_SUCCESS_COMMIT = scmVars.GIT_PREVIOUS_SUCCESSFUL_COMMIT ?: ''
                    echo "Checked out commit: ${env.CURRENT_COMMIT}"
                    echo "Previous successful commit: ${env.PREV_SUCCESS_COMMIT ?: '(none)'}"
                }
            }
        }

        stage('Validate Host Config & Docker') {
            steps {
                sh '''
                    set -eu
                    echo "Checking Docker daemon and Compose v2..."
                    docker version --format 'Docker Client: {{.Client.Version}} | Server: {{.Server.Version}}'
                    docker compose version

                    echo "Verifying Debian host-only configuration files..."
                    test -f "${COMPOSE_FILE}"      || { echo "ERROR: Missing ${COMPOSE_FILE}"; exit 1; }
                    test -f "${BACKEND_ENV_FILE}"  || { echo "ERROR: Missing ${BACKEND_ENV_FILE}"; exit 1; }
                    test -f "${FRONTEND_ENV_FILE}" || { echo "ERROR: Missing ${FRONTEND_ENV_FILE}"; exit 1; }
                    test -d "${SPRING_CONFIG_DIR}" || { echo "ERROR: Missing directory ${SPRING_CONFIG_DIR}"; exit 1; }

                    mkdir -p "${DEPLOY_DIR}"
                    if [ ! -f "${IMAGE_TAGS_FILE}" ]; then
                        printf 'BACKEND_IMAGE_TAG=latest\nFRONTEND_IMAGE_TAG=latest\n' > "${IMAGE_TAGS_FILE}"
                    fi
                '''
            }
        }

        stage('Discover & Select Module Jenkinsfiles') {
            steps {
                script {
                    // Find every module Jenkinsfile beneath root while skipping root ./Jenkinsfile and build/cache directories
                    def rawFound = sh(
                            script: '''
                            set -eu
                            find . -mindepth 2 -maxdepth "${MAX_SEARCH_DEPTH}" -type f -name "${MODULE_FILENAME}" \
                                -not -path './.git/*' \
                                -not -path '*/node_modules/*' \
                                -not -path '*/build/*' \
                                -not -path '*/dist/*' \
                                -not -path '*/target/*' \
                                -not -path '*/.gradle/*' \
                                -not -path '*/@tmp/*' \
                                | sed 's|^\./||; s|/'"${MODULE_FILENAME}"'$||' \
                                | sort -u
                        ''',
                            returnStdout: true
                    ).trim()

                    def discovered = []
                    if (rawFound) {
                        def foundLines = rawFound.readLines()
                        for (int i = 0; i < foundLines.size(); i++) {
                            def entry = foundLines[i].trim()
                            if (entry) {
                                discovered.add(entry)
                            }
                        }
                    }

                    if (discovered.isEmpty()) {
                        error("No module ${env.MODULE_FILENAME} files found (depth 2..${env.MAX_SEARCH_DEPTH}).")
                    }

                    // Order discovered modules using MODULE_ORDER first, then remaining modules alphabetically
                    def orderedModules = []
                    def priorityParts = (env.MODULE_ORDER ?: '').split(',')
                    for (int i = 0; i < priorityParts.size(); i++) {
                        def p = priorityParts[i].trim().replaceAll('^/+|/+$', '')
                        if (p && discovered.contains(p) && !orderedModules.contains(p)) {
                            orderedModules.add(p)
                        }
                    }
                    for (int i = 0; i < discovered.size(); i++) {
                        def m = discovered[i]
                        if (!orderedModules.contains(m)) {
                            orderedModules.add(m)
                        }
                    }

                    echo "Discovered module Jenkinsfiles (ordered): ${orderedModules.join(', ')}"

                    // Decide which modules to run
                    def selectedModules = []
                    def manualTargets = (params.TARGET_MODULES ?: '').trim()

                    if (manualTargets) {
                        def targetParts = manualTargets.split(',')
                        for (int i = 0; i < targetParts.size(); i++) {
                            def target = targetParts[i].trim().replaceAll('^/+|/+$', '')
                            if (!target) {
                                continue
                            }
                            if (!orderedModules.contains(target)) {
                                error("Requested TARGET_MODULES entry '${target}' has no ${env.MODULE_FILENAME} (discovered: ${orderedModules.join(', ')}).")
                            }
                            if (!selectedModules.contains(target)) {
                                selectedModules.add(target)
                            }
                        }
                        // Preserve priority order for manually specified modules
                        def sortedManual = []
                        for (int i = 0; i < orderedModules.size(); i++) {
                            if (selectedModules.contains(orderedModules[i])) {
                                sortedManual.add(orderedModules[i])
                            }
                        }
                        selectedModules = sortedManual
                        echo "Manual TARGET_MODULES override active -> running: ${selectedModules.join(', ')}"
                    } else if (params.FORCE_FULL_BUILD || !env.PREV_SUCCESS_COMMIT) {
                        selectedModules = orderedModules
                        echo "Running all modules (FORCE_FULL_BUILD=${params.FORCE_FULL_BUILD}, no previous commit=${!env.PREV_SUCCESS_COMMIT})."
                    } else {
                        def prevExists = sh(
                                script: "git cat-file -e '${env.PREV_SUCCESS_COMMIT}^{commit}' 2>/dev/null",
                                returnStatus: true
                        ) == 0

                        if (!prevExists) {
                            selectedModules = orderedModules
                            echo "Previous commit ${env.PREV_SUCCESS_COMMIT} not found in local git history; running all modules."
                        } else {
                            def changedRaw = sh(
                                    script: "git diff --name-only '${env.PREV_SUCCESS_COMMIT}' HEAD",
                                    returnStdout: true
                            ).trim()

                            def changedFiles = []
                            if (changedRaw) {
                                def diffLines = changedRaw.readLines()
                                for (int i = 0; i < diffLines.size(); i++) {
                                    def f = diffLines[i].trim()
                                    if (f) {
                                        changedFiles.add(f)
                                    }
                                }
                            }

                            if (changedFiles.contains(env.MODULE_FILENAME)) {
                                selectedModules = orderedModules
                                echo "Root ${env.MODULE_FILENAME} changed; running all discovered modules."
                            } else {
                                for (int i = 0; i < orderedModules.size(); i++) {
                                    def mod = orderedModules[i]
                                    def prefix = mod + '/'
                                    def matched = false
                                    for (int j = 0; j < changedFiles.size(); j++) {
                                        if (changedFiles[j].startsWith(prefix)) {
                                            matched = true
                                            break
                                        }
                                    }
                                    if (matched) {
                                        selectedModules.add(mod)
                                    }
                                }
                            }
                        }
                    }

                    // Persist selection as a newline-free CSV string in env for the next stage
                    env.SELECTED_MODULES = selectedModules.join(',')
                    echo "Modules queued for execution (${selectedModules.size()}): ${env.SELECTED_MODULES ?: '(none)'}"
                }
            }
        }

        stage('Execute Module Jenkinsfiles') {
            when {
                expression { env.SELECTED_MODULES?.trim() }
            }
            steps {
                script {
                    def modulesToRun = []
                    def parts = env.SELECTED_MODULES.split(',')
                    for (int i = 0; i < parts.size(); i++) {
                        def m = parts[i].trim()
                        if (m) {
                            modulesToRun.add(m)
                        }
                    }

                    def succeeded = []
                    def failed = []

                    // Sequential execution keeps RAM/CPU bounded on single-host Debian servers
                    for (int i = 0; i < modulesToRun.size(); i++) {
                        def moduleDir = modulesToRun[i]
                        def moduleName = moduleDir.replace('/', '-')
                        echo "============================================================"
                        echo "Executing module [${i + 1}/${modulesToRun.size()}]: ${moduleDir} (mode: ${params.EXECUTION_MODE})"
                        echo "============================================================"

                        try {
                            if (params.EXECUTION_MODE == 'LOAD') {
                                stage("Module: ${moduleDir}") {
                                    dir(moduleDir) {
                                        withEnv([
                                                "MODULE_DIR=${moduleDir}",
                                                "MODULE_NAME=${moduleName}",
                                                "NO_CACHE_BUILD=${params.NO_CACHE_BUILD}",
                                                "ROOT_WORKSPACE=${env.WORKSPACE}"
                                        ]) {
                                            load env.MODULE_FILENAME
                                        }
                                    }
                                }
                            } else {
                                // JOB mode: triggers an existing Pipeline job whose Script Path is "${moduleDir}/${env.MODULE_FILENAME}"
                                def jobName = "${env.CHILD_JOB_PREFIX}${moduleName}"
                                stage("Trigger Job: ${jobName}") {
                                    echo "Triggering child Jenkins job '${jobName}' for ${moduleDir}/${env.MODULE_FILENAME}"
                                    build(job: jobName, propagate: true, wait: true)
                                }
                            }
                            succeeded.add(moduleDir)
                        } catch (err) {
                            failed.add(moduleDir)
                            echo "ERROR: Module '${moduleDir}' failed: ${err.getMessage()}"
                            if (params.FAIL_FAST) {
                                env.MODULE_RESULTS_SUMMARY = "Succeeded: ${succeeded.join(', ') ?: '(none)'} | Failed: ${failed.join(', ')}"
                                throw err
                            }
                            currentBuild.result = 'FAILURE'
                        }
                    }

                    env.MODULE_RESULTS_SUMMARY = "Succeeded: ${succeeded.join(', ') ?: '(none)'} | Failed: ${failed.join(', ') ?: '(none)'}"
                    echo "Module execution summary -> ${env.MODULE_RESULTS_SUMMARY}"
                }
            }
        }
    }

    post {
        always {
            sh '''
                # Reclaim dangling Docker layers and BuildKit cache older than 7 days
                docker image prune -f || true
                docker builder prune -f --filter "until=168h" || true
            '''
        }
        success {
            echo "Orchestrator succeeded for build #${env.BUILD_NUMBER} (${env.MODULE_RESULTS_SUMMARY ?: 'no modules required rebuild'})."
        }
        failure {
            echo "Orchestrator failed on build #${env.BUILD_NUMBER} (${env.MODULE_RESULTS_SUMMARY ?: 'failed before module execution'})."
        }
    }
}