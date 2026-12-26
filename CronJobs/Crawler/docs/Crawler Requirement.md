Create a web-page Crawler application in Node.js with TypeScript with the following requirements
- The application must fetch a list of URLs using the API [GET] `<HOST>/api/v1/web-watch`
- The following is the structure of the API
```json
   [
	   {
		    "id": "efe2902f-1809-4c2a-bb98-3ef979dc31e3",
		    "label": "India TV",
		    "URL": "https://www.indiatv.in/",
		    "isPaused": false,
		    "lastRun": null,
		    "lastSeen": null,
		    "status": null
		}
   ]
```

-  For every URL that is not paused, do the following, 
	- crawl the URL page and get the latest content from the page. Make sure the pages can be single-page applications, so use Playwright to get the content of the page
	- Once the page content is received, compare it with the previous version stored in SQLite and check whether any changes have occurred.
	- Update or insert the new content into the SQLite database (for the first run) so it is available for comparison in the next run.
	- Once the above process is complete, call the following API [POST]`<HOST>/api/v1/web-watch/{id}/crawl` with the following details
		  - The `id` mentioned in the URL should be replaced with the ID received in the response with the page URL
		  - Pass status as payload with the request. Status can have the following values
			  - `CHANGE_DETECTED` indicates that any changes in the page were detected
			  - `NO_CHANGES` in case there are no changes observed
			  - `ERROR`: While crawling or inserting the record, if any error happens, use Error status
- While writing code, follow good coding practices.
	- Every function or method should do only one thing.
	- Split out the code into multiple files if needed
	- Every function should have type checking.
- This code will be running inside a docker container, so write a docker file for the project.
	- Write in a way even if the docker container is stoped, SQLite data should not wipes
- Write a detailed Readme doc at the root level with proper installation and deployment process
- Create a envirement file which will have the details of API and other details needed if appliacation needed to run in multiple enveiroment.