FROM node:24-bookworm-slim
  
RUN apt-get update && apt-get upgrade -y && \
    apt-get install -y bash git openssh-client libwrap0

RUN npm install pm2 -g

USER node
RUN mkdir -p /home/node/app
WORKDIR /home/node/app

COPY . /home/node/app/


# Install app dependencies
ENV NPM_CONFIG_LOGLEVEL=warn
RUN npm install --development

# dicom-dimse-native is optional and npm drops it silently when its install fails. On new Node versions
# its prebuild-install asks for a prebuilt binary with a wrong N-API version (napi-v137), which does not
# exist, and there is no cmake to build it. Install it without scripts and fetch the N-API 4 binary.
RUN npm install --no-save --ignore-scripts \
      "dicom-dimse-native@$(node -p "require('./package.json').optionalDependencies['dicom-dimse-native']")" && \
    cd node_modules/dicom-dimse-native && npx prebuild-install -r napi -t 4

# Expose the listening port of your app
EXPOSE 8080

# Show current folder structure in logs
RUN ls -al -R

CMD [ "pm2-runtime", "start", "ecosystem.config.js" ]
